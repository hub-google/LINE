
-- QueueMonster: event-driven notification delivery and on-demand pickup release.
create or replace function private.so_qm_kick_line() returns bigint
language plpgsql security definer set search_path='' as $$
declare v_token text; v_request bigint;
begin
 if not exists(select 1 from public.qm_line_notice_outbox where status in ('PENDING','RETRY') and next_attempt_at<=now()) then return null; end if;
 if current_setting('qm.dispatch_xid',true)=pg_current_xact_id()::text then return null; end if;
 select secret into v_token from public.qm_line_worker_keys where name='notices';
 if v_token is null then raise exception 'LINE worker credential missing'; end if;
 select net.http_post(url:='https://unapiwajmgqqtdkixaab.supabase.co/functions/v1/line-bridge?action=dispatch-pending',
 headers:=jsonb_build_object('Content-Type','application/json','x-line-worker-key',v_token),body:='{}'::jsonb,timeout_milliseconds:=9000) into v_request;
 perform set_config('qm.dispatch_xid',pg_current_xact_id()::text,true);
 return v_request;
end $$;
revoke all on function private.so_qm_kick_line() from public,anon,authenticated;
create or replace function private.so_qm_outbox_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('PENDING','RETRY') and new.next_attempt_at<=now() then
  if tg_op='UPDATE' then
   if row(new.status,new.next_attempt_at) is not distinct from row(old.status,old.next_attempt_at) then return null; end if;
  end if;
  begin perform private.so_qm_kick_line(); exception when others then raise warning 'QM dispatch wake failed: %',sqlstate; end;
 end if;
 return null;
end $$;
revoke all on function private.so_qm_outbox_event() from public,anon,authenticated;
drop trigger if exists qm_outbox_event_dispatch on public.qm_line_notice_outbox;
create trigger qm_outbox_event_dispatch after insert or update of status,next_attempt_at on public.qm_line_notice_outbox for each row execute function private.so_qm_outbox_event();
create or replace function public.so_line_dispatch_due() returns bigint
language plpgsql security definer set search_path='' as $$
begin
 update public.qm_line_notice_outbox set status='RETRY',processing_at=null,last_error='WORKER_INTERRUPTED',next_attempt_at=now()
 where status='PROCESSING' and processing_at<now()-interval '10 minutes';
 return private.so_qm_kick_line();
end $$;
revoke all on function public.so_line_dispatch_due() from public,anon,authenticated;
-- Preserve the deployed ranking and deduplication logic, scoped to changed tenant.
create or replace function private.so_qm_queue_near_for_tenant(p_tenant uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
 with eligible as (
 select k.tenant_id,k.id from public.qm_tickets k
 join public.qm_tenants t on t.id=k.tenant_id and t.status='ACTIVE'
 where k.tenant_id=p_tenant and k.deleted_at is null and k.status='WAITING'
 and k.queue_near_alert_threshold in (3,5)
 and not exists(select 1 from public.qm_line_notice_outbox sent where sent.tenant_id=k.tenant_id and sent.event_kind='QUEUE_NEAR' and sent.reference_id=k.id and sent.status<>'SKIPPED')
 and (select count(*) from public.qm_tickets ahead
 where ahead.tenant_id=k.tenant_id and ahead.status='WAITING'
 and ahead.service_unit_id is not distinct from k.service_unit_id
 and ahead.service_session_id is not distinct from k.service_session_id
 and ahead.queue_session_code is not distinct from k.queue_session_code
 and ahead.deleted_at is null
 and (ahead.business_date,ahead.queue_joined_at,ahead.ticket_no,ahead.id)<(k.business_date,k.queue_joined_at,k.ticket_no,k.id))<=k.queue_near_alert_threshold
 order by k.created_at limit 500),
 enqueued as (insert into public.qm_line_notice_outbox(tenant_id,event_kind,reference_id)
 select e.tenant_id,'QUEUE_NEAR',e.id from eligible e
 on conflict(tenant_id,event_kind,reference_id) do update set status='PENDING',attempts=0,processing_at=null,last_error=null,next_attempt_at=now()
 where qm_line_notice_outbox.status='SKIPPED' returning id)
 select count(*) into v_count from enqueued;
 return v_count;
end $$;
revoke all on function private.so_qm_queue_near_for_tenant(uuid) from public,anon,authenticated;
create or replace function private.so_qm_queue_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.status<>'WAITING' and new.status<>'WAITING' then return null; end if;
  if row(old.tenant_id,old.status,old.deleted_at,old.queue_near_alert_threshold,old.service_unit_id,old.service_session_id,old.queue_session_code,old.business_date,old.queue_joined_at,old.ticket_no)
   is not distinct from row(new.tenant_id,new.status,new.deleted_at,new.queue_near_alert_threshold,new.service_unit_id,new.service_session_id,new.queue_session_code,new.business_date,new.queue_joined_at,new.ticket_no) then return null; end if;
 end if;
 begin
  if tg_op='DELETE' then
   if old.status='WAITING' then perform private.so_qm_queue_near_for_tenant(old.tenant_id); end if;
  elsif tg_op='INSERT' then
   if new.status='WAITING' then perform private.so_qm_queue_near_for_tenant(new.tenant_id); end if;
  else
   perform private.so_qm_queue_near_for_tenant(new.tenant_id);
   if old.tenant_id is distinct from new.tenant_id then perform private.so_qm_queue_near_for_tenant(old.tenant_id); end if;
  end if;
 exception when others then raise warning 'QM queue wake failed: %',sqlstate;
 end;
 return null;
end $$;
revoke all on function private.so_qm_queue_event() from public,anon,authenticated;
drop trigger if exists qm_queue_event_near on public.qm_tickets;
create trigger qm_queue_event_near after insert or update or delete on public.qm_tickets for each row execute function private.so_qm_queue_event();
-- Preserve authoritative 15-second cancellation window. Arm only on demand.
create or replace function private.so_qm_pickup_set_active(p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare v_job bigint;
begin
 perform pg_advisory_xact_lock(717291,24);
 select jobid into v_job from cron.job where jobname='queue-monster-pickup-release' and username=current_user and active is distinct from p_active;
 if v_job is not null then perform cron.alter_job(job_id:=v_job,active:=p_active); end if;
end $$;
revoke all on function private.so_qm_pickup_set_active(boolean) from public,anon,authenticated;
create or replace function private.so_qm_pickup_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='NEW' and new.release_notified_at is null then
  begin perform private.so_qm_pickup_set_active(true); exception when others then raise warning 'QM pickup wake failed: %',sqlstate; end;
 end if;
 return null;
end $$;
revoke all on function private.so_qm_pickup_event() from public,anon,authenticated;
drop trigger if exists qm_pickup_event_arm on public.qm_pickup_orders;
create trigger qm_pickup_event_arm after insert or update of status,release_notified_at on public.qm_pickup_orders for each row execute function private.so_qm_pickup_event();
create or replace function private.so_pickup_release_due() returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.qm_pickup_orders set release_notified_at=clock_timestamp()
 where release_notified_at is null and status='NEW' and created_at<=clock_timestamp()-interval '15 seconds';
 perform pg_advisory_xact_lock(717291,24);
 if not exists(select 1 from public.qm_pickup_orders where release_notified_at is null and status='NEW') then
  perform private.so_qm_pickup_set_active(false);
 end if;
end $$;
revoke all on function private.so_pickup_release_due() from public,anon,authenticated;
-- One minute job: future reminders, retry/recovery, missed event reconciliation every five minutes.
create or replace function private.so_qm_maintenance() returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.qm_pickup_orders where release_notified_at is null and status='NEW') then
  perform private.so_qm_pickup_set_active(true);
 end if;
 perform public.so_booking_enqueue_reminders();
 if extract(minute from now())::integer % 5=0 then
  perform public.so_queue_enqueue_near_alerts();
 end if;
 perform public.so_line_dispatch_due();
end $$;
revoke all on function private.so_qm_maintenance() from public,anon,authenticated;
select cron.unschedule(jobid) from cron.job where jobname in ('line-saas-notification-outbox','line-saas-queue-near-alert');
select cron.alter_job(job_id:=jobid,command:='select private.so_qm_maintenance()') from cron.job where jobname='line-saas-booking-reminders';
select private.so_qm_pickup_set_active(exists(select 1 from public.qm_pickup_orders where release_notified_at is null and status='NEW'));
