(function(){
  "use strict";
  var tabs=Array.from(document.querySelectorAll("[data-mode]"));
  function setMode(mode,focus){
    tabs.forEach(function(tab){
      var selected=tab.getAttribute("data-mode")===mode;
      tab.setAttribute("aria-selected",String(selected));tab.tabIndex=selected?0:-1;
      if(focus&&selected)tab.focus();
    });
    document.querySelectorAll(".mode-panel").forEach(function(panel){panel.hidden=panel.id!=="mode-"+mode;});
  }
  tabs.forEach(function(tab,index){
    tab.addEventListener("click",function(){setMode(tab.getAttribute("data-mode"),false);});
    tab.addEventListener("keydown",function(e){
      if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;
      e.preventDefault();
      setMode(tabs[(index+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length].getAttribute("data-mode"),true);
    });
  });
  var sections=Array.from(document.querySelectorAll(".main > .content-section"));
  var links=Array.from(document.querySelectorAll(".side a, .mobile-guide-links a"));
  var desktop=Array.from(document.querySelectorAll(".side a"));
  var mobile=document.getElementById("mobile-guide-nav");
  var label=document.getElementById("mobile-guide-label");
  var pager=document.querySelector(".guide-pager");
  var prev=document.getElementById("guide-prev"),next=document.getElementById("guide-next");
  if(!sections.length||!desktop.length||!pager)return;
  function chapterName(i){return desktop[i].textContent.trim().replace(/^\d+\s*/,"");}
  function showChapter(id,move,focus,mode){
    var index=sections.findIndex(function(s){return s.id===id;});
    if(index<0)return false;
    if(id==="mode"&&mode)setMode(mode,false);
    sections.forEach(function(s,i){s.hidden=i!==index;});
    links.forEach(function(a){
      var active=a.getAttribute("href")==="#"+id;
      a.classList.toggle("active",active);
      if(active)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current");
    });
    if(label)label.textContent=String(index+1).padStart(2,"0")+" / 09　"+chapterName(index);
    if(mobile)mobile.open=false;
    prev.hidden=index===0;next.hidden=index===sections.length-1;
    if(index>0){prev.href="#"+sections[index-1].id;prev.textContent="← "+chapterName(index-1);}
    if(index<sections.length-1){next.href="#"+sections[index+1].id;next.textContent=chapterName(index+1)+" →";}
    pager.hidden=false;
    if(move)window.scrollTo({top:0,behavior:"instant"});
    if(focus){
      var heading=sections[index].querySelector("h2");
      if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
    }
    return true;
  }
  function readHash(move,focus){
    var hash=location.hash.slice(1);
    if(hash==="mode-own")return showChapter("mode",move,focus,"own");
    if(!hash||hash==="guide")return showChapter("apply",move,focus);
    return showChapter(hash,move,focus,hash==="mode"?"platform":null);
  }
  links.concat([prev,next]).forEach(function(link){
    link.addEventListener("click",function(e){
      if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      var hash=link.getAttribute("href");
      if(!hash||hash.charAt(0)!=="#")return;
      e.preventDefault();
      if(location.hash!==hash)history.pushState(null,"",hash);
      readHash(true,true);
    });
  });
  if(mobile)document.addEventListener("keydown",function(e){
    if(e.key==="Escape"&&mobile.open){mobile.open=false;mobile.querySelector("summary").focus();}
  });
  // Keep the actual guide's original HTML previews, show them below the instructions.
  document.querySelectorAll(".panel.example").forEach(function(panel){
    var screen=panel.querySelector(":scope > .screen"),howto=panel.querySelector(":scope > .howto");
    if(!screen||!howto)return;
    var frame=document.createElement("div");frame.className="guide-screen-frame";
    var heading=document.createElement("div");heading.className="guide-screen-label";
    heading.textContent="店家端｜操作畫面示範";
    frame.appendChild(heading);frame.appendChild(screen);panel.appendChild(frame);
  });
  window.addEventListener("hashchange",function(){readHash(true,false);});
  window.addEventListener("popstate",function(){readHash(true,false);});
  if(!readHash(false,false))showChapter("apply",false,false);
  document.body.classList.add("guide-chapter-mode");
})();