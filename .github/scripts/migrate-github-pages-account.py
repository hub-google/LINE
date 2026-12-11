#!/usr/bin/env python3
"""Migrate only GitHub Pages URLs from the renamed account, retaining LIFF IDs."""
import json
import os
import sys
import urllib.parse
import urllib.request

OLD = "hub-google.github.io"
NEW = "lab-google.github.io"

def migrate(url):
    if not isinstance(url, str):
        return url
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme == "https" and parsed.netloc.lower() == OLD:
        return urllib.parse.urlunsplit(parsed._replace(netloc=NEW))
    return url

def api(method, url, token=None, body=None, form=None):
    headers = {}
    data = None
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    if form is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        data = urllib.parse.urlencode(form).encode()
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=30) as response:
        raw = response.read()
        return json.loads(raw) if raw else {}

def supabase():
    token = os.environ["SUPABASE_ACCESS_TOKEN"]
    if not token:
        raise RuntimeError("Missing Supabase access token")
    for project in ("fanffwnhkxpfhttylntw", "unapiwajmgqqtdkixaab"):
        url = "https://api.supabase.com/v1/projects/" + project + "/config/auth"
        before = api("GET", url, token=token)
        raw = before.get("uri_allow_list") or ""
        if not isinstance(raw, str):
            raise RuntimeError("Unexpected redirect list format")
        items = [x.strip() for x in raw.split(",") if x.strip()]
        updated = list(dict.fromkeys(migrate(x) for x in items))
        site = before.get("site_url")
        body = {}
        if updated != items:
            body["uri_allow_list"] = ",".join(updated)
        if migrate(site) != site:
            body["site_url"] = migrate(site)
        if body:
            api("PATCH", url, token=token, body=body)
        after = api("GET", url, token=token)
        actual = {x.strip() for x in (after.get("uri_allow_list") or "").split(",") if x.strip()}
        if actual != set(updated) or after.get("site_url") != migrate(site):
            raise RuntimeError("Supabase verification failed: " + project)
        print("Supabase verified:", project, "redirects migrated:", sum(migrate(x) != x for x in items))

def line():
    channel = os.environ["LINE_LOGIN_CHANNEL_ID"]
    secret = os.environ["LINE_LOGIN_CHANNEL_SECRET"]
    if not channel or not secret:
        raise RuntimeError("Missing LINE channel credentials")
    token = api("POST", "https://api.line.me/v2/oauth/accessToken",
                form={"grant_type": "client_credentials", "client_id": channel,
                      "client_secret": secret})["access_token"]
    base = "https://api.line.me/liff/v1/apps"
    before = api("GET", base, token=token)["apps"]
    expected = {}
    for app in before:
        view = app.get("view") or {}
        url = view.get("url")
        new = migrate(url)
        app_id = app["liffId"]
        expected[app_id] = new
        if new != url:
            api("PUT", base + "/" + urllib.parse.quote(app_id, safe=""), token=token,
                body={"view": {"type": view["type"], "url": new}})
            print("Migrated existing LIFF:", app_id)
    after = api("GET", base, token=token)["apps"]
    actual = {app["liffId"]: (app.get("view") or {}).get("url") for app in after}
    if actual != expected:
        raise RuntimeError("LIFF ID or endpoint verification failed")
    print("LINE verified:", len(actual), "existing LIFF IDs retained")

if __name__ == "__main__":
    {"supabase": supabase, "line": line}[sys.argv[1]]()
