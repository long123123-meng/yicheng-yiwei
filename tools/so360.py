# -*- coding: utf-8 -*-
import urllib.request, urllib.parse, json, io, sys
from PIL import Image
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36"

def search(q, pn=40):
    url="https://image.so.com/j?q="+urllib.parse.quote(q)+"&src=srp&sn=0&pn=%d"%pn
    req=urllib.request.Request(url, headers={"User-Agent":UA,"Referer":"https://image.so.com/"})
    return json.loads(urllib.request.urlopen(req,timeout=15).read().decode('utf-8','ignore')).get('list',[])

def fetch(u):
    req=urllib.request.Request(u, headers={"User-Agent":UA,"Referer":"https://image.so.com/"})
    return urllib.request.urlopen(req,timeout=15).read()

def cover(raw, out, size=(1000,750)):
    im=Image.open(io.BytesIO(raw)).convert('RGB')
    w,h=im.size; tw,th=size; t=tw/th
    if w/h>t:
        nw=int(h*t); x=(w-nw)//2; im=im.crop((x,0,x+nw,h))
    else:
        nh=int(w/t); y=max(0,int((h-nh)*0.38)); im=im.crop((0,y,w,y+nh))
    im=im.resize(size, Image.LANCZOS)
    im.save(out,"JPEG",quality=82,optimize=True,progressive=True)

def grab(q, out, must, min_w=900):
    best=None
    for it in search(q):
        title=it.get('title') or ''
        if must not in title: continue
        w,h=int(it.get('width') or 0), int(it.get('height') or 0)
        if w<min_w or h<500: continue
        if not (1.15<=w/h<=2.2): continue
        u=it.get('img') or it.get('thumb')
        if not u: continue
        try: raw=fetch(u)
        except Exception: continue
        if len(raw)<60*1024: continue
        try:
            im=Image.open(io.BytesIO(raw)); iw,ih=im.size
        except Exception: continue
        if iw<800: continue
        s=min(iw,3000)/1000 + (1 if 1.3<=iw/ih<=1.8 else 0) + (0.5 if must in title else 0)
        if best is None or s>best[0]: best=(s,raw,u,title)
    if best:
        cover(best[1], out); print("ok",out,round(best[0],2),best[2][:90],"|",best[3][:40]); return True
    print("fail",out); return False
