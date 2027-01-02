"""app_tube.py — YouTube's player on the old WebViews of head units.

YouTube's player page (youtube.com/embed/…) now calls functions that a WebView from before 2019 does not have
(queueMicrotask first of all), and stops there: a black box with a grey play sign. The page is read here instead, with the
same address, the same browser name and the Referer the player asks for, and the missing functions are put in front of its
first script. Any trouble: null, and the WebView loads the page by itself as before.

  class Tube extends WebViewClient      // the client of the video's own page (Main.tube)
    static String ua                    // the WebView's own browser name, set in Main.onCreate
    static int clean                    // 1: without ads («بدون إعلانات» on the YouTube page); tube("noads") / tube("ads")
    static WebResourceResponse embed(String url)
    static WebResourceResponse ad(String url)      // an address that serves nothing but ads: answered here with nothing
  class Face extends WebChromeClient    // no grey play sign over a video that has no picture yet
    static Bitmap blank()
"""
from dex import ClassDef, ACC_PUBLIC, ACC_STATIC
import dexcheck

TUBE = 'Lcom/carnav/camry/Tube;'
STR = 'Ljava/lang/String;'
WRR = 'Landroid/webkit/WebResourceResponse;'
WV = 'Landroid/webkit/WebView;'
FACE = 'Lcom/carnav/camry/Face;'
BMP = 'Landroid/graphics/Bitmap;'
dexcheck.SUPER.update({TUBE: 'Landroid/webkit/WebViewClient;', FACE: 'Landroid/webkit/WebChromeClient;', BMP: 'Ljava/lang/Object;'})

# ES5, no double quotes, no backslashes (it sits in a const-string)
POLY = '''(function(w){
var O=Object,A=Array.prototype,S=String.prototype,P=w.Promise,E=w.Element&&w.Element.prototype;
function d(o,k,f){if(o&&!(k in o))try{O.defineProperty(o,k,{value:f,configurable:true,writable:true})}catch(e){o[k]=f}}
function L(a){return Array.from?Array.from(a):A.slice.call(a)}
d(w,'globalThis',w);
d(w,'queueMicrotask',function(f){var Q=w.Promise;if(Q&&Q.resolve)Q.resolve().then(f)['catch'](function(e){setTimeout(function(){throw e},0)});else setTimeout(f,0)});
function flat(a,n,r){for(var i=0;i<a.length;i++)if(n>0&&Array.isArray(a[i]))flat(a[i],n-1,r);else r.push(a[i]);return r}
d(A,'flat',function(n){return flat(this,n===undefined?1:n,[])});
d(A,'flatMap',function(f,t){return flat(A.map.call(this,f,t),1,[])});
function at(n){n=n|0;return this[n<0?this.length+n:n]}
d(A,'at',at);
d(S,'at',function(n){n=n|0;return String(this).charAt(n<0?this.length+n:n)||undefined});
d(A,'findLast',function(f,t){for(var i=this.length-1;i>=0;i--)if(f.call(t,this[i],i,this))return this[i]});
d(A,'findLastIndex',function(f,t){for(var i=this.length-1;i>=0;i--)if(f.call(t,this[i],i,this))return i;return -1});
d(S,'replaceAll',function(a,b){return a instanceof RegExp?this.replace(a,b):this.split(a).join(typeof b==='function'?b(a):b)});
d(S,'trimStart',function(){return (this+'.').trim().slice(0,-1)});
d(S,'trimEnd',function(){return ('.'+this).trim().slice(1)});
d(S,'matchAll',function(r){var s=String(this),x=new RegExp(r.source,r.flags||'g'),o=[],m;while((m=x.exec(s))){o.push(m);if(m[0]==='')x.lastIndex++}
return w.Symbol&&o[Symbol.iterator]?o[Symbol.iterator]():o});
d(O,'fromEntries',function(e){var r={};L(e).forEach(function(p){r[p[0]]=p[1]});return r});
d(O,'hasOwn',function(o,k){return O.prototype.hasOwnProperty.call(o,k)});
if(P){d(P,'allSettled',function(a){return P.all(L(a).map(function(p){return P.resolve(p).then(function(v){return{status:'fulfilled',value:v}},
function(e){return{status:'rejected',reason:e}})}))});
d(P.prototype,'finally',function(f){return this.then(function(v){return P.resolve(f()).then(function(){return v})},
function(e){return P.resolve(f()).then(function(){throw e})})})}
if(E){d(E,'replaceChildren',function(){while(this.firstChild)this.removeChild(this.firstChild);for(var i=0;i<arguments.length;i++)
this.appendChild(typeof arguments[i]==='string'?document.createTextNode(arguments[i]):arguments[i])});
d(E,'toggleAttribute',function(n,f){var h=this.hasAttribute(n);if(f===undefined)f=!h;if(f&&!h)this.setAttribute(n,'');if(!f&&h)this.removeAttribute(n);return !!f})}
if(!w.ResizeObserver){w.ResizeObserver=function(f){var s=this;s.l=[];s.f=function(){var r=[];s.l.forEach(function(e){var x=e.n.clientWidth,y=e.n.clientHeight;
if(x!==e.w||y!==e.h){e.w=x;e.h=y;r.push({target:e.n,contentRect:e.n.getBoundingClientRect(),borderBoxSize:[{inlineSize:x,blockSize:y}],contentBoxSize:[{inlineSize:x,blockSize:y}]})}});
if(r.length)f(r,s)}};
w.ResizeObserver.prototype={observe:function(n){this.l.push({n:n,w:-1,h:-1});if(!this.t)this.t=setInterval(this.f,400);setTimeout(this.f,0)},
unobserve:function(n){this.l=this.l.filter(function(e){return e.n!==n})},disconnect:function(){this.l=[];clearInterval(this.t);this.t=0}}}
if(!w.AbortController){w.AbortSignal=function(){this.aborted=false;this.l=[];this.onabort=null};
w.AbortSignal.prototype={addEventListener:function(t,f){this.l.push(f)},removeEventListener:function(t,f){this.l=this.l.filter(function(x){return x!==f})},
throwIfAborted:function(){if(this.aborted)throw this.reason}};
w.AbortController=function(){this.signal=new w.AbortSignal()};
w.AbortController.prototype.abort=function(r){var s=this.signal,e={type:'abort',target:s};if(s.aborted)return;s.aborted=true;s.reason=r||new Error('aborted');
if(s.onabort)s.onabort(e);s.l.slice().forEach(function(f){if(f.handleEvent)f.handleEvent(e);else f.call(s,e)})}}
d(w,'structuredClone',function(v){return v===undefined?v:JSON.parse(JSON.stringify(v))});
})(window);'''.replace('\n', '')
assert '"' not in POLY and '\\' not in POLY and '</' not in POLY

# without ads: what a browser's ad blocker does. The servers below are not asked at all; an ad that comes with the video all
# the same is muted, its «تخطي» pressed, or (no button, or one that does not listen) run to its end; the ad cards of the site are not shown. It must never touch the
# video itself: it waits until the player has said «ad» twice running, and leaves anything longer than an ad alone.
AD_SERVERS = ['doubleclick.net/', 'googlesyndication.com/', 'googleadservices.com/', '2mdn.net/', 'imasdk.googleapis.com/',
              'youtube.com/pagead/', 'youtube.com/api/stats/ads']
SKIP = '''(function(){if(window.__na)return;window.__na=1;
var d=document,s=d.createElement('style'),seen=0,mine=0,hit=0;
s.textContent='ad-slot-renderer,ytm-promoted-sparkles-web-renderer,ytm-promoted-sparkles-text-search-renderer,ytm-promoted-video-renderer,ytm-companion-slot,ytm-companion-ad-renderer,#player-ads,#masthead-ad,.ytp-ad-overlay-container,.ytp-ad-image-overlay,.ytp-suggested-action-badge{display:none!important}';
(d.head||d.documentElement).appendChild(s);
setInterval(function(){
var p=d.querySelector('.html5-video-player.ad-showing,.html5-video-player.ad-interrupting'),v,b,i;
if(!p){seen=hit=0;if(mine){mine=0;v=d.querySelector('.html5-video-player video');if(v)v.muted=false}return}
v=p.querySelector('video');
if(v&&!v.muted){v.muted=true;mine=1}
if(++seen<2)return;
b=p.querySelectorAll('.ytp-skip-ad-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button');
for(i=0;i<b.length&&hit<2;i++)if(b[i].offsetWidth){hit++;window.__skipped=(window.__skipped||0)+1;b[i].click();return}
if(v&&v.duration>0&&v.duration<190&&v.currentTime<v.duration-.6){window.__skipped=(window.__skipped||0)+1;v.currentTime=v.duration-.1}
},250)})()'''.replace('\n', '')
assert '"' not in SKIP and '\\' not in SKIP and '</' not in SKIP


def face_class():
    f = ClassDef(FACE, 'Landroid/webkit/WebChromeClient;')
    f.method('<init>', [], 'V', 1, '''
        invoke-direct {p0}, Landroid/webkit/WebChromeClient;-><init>()V
        return-void
    ''')
    f.method('blank', [], BMP, 3, '''
        const/4 v0, 1
        sget-object v1, Landroid/graphics/Bitmap$Config;->ARGB_8888:Landroid/graphics/Bitmap$Config;
        invoke-static {v0, v0, v1}, Landroid/graphics/Bitmap;->createBitmap(IILandroid/graphics/Bitmap$Config;)Landroid/graphics/Bitmap;
        move-result-object v0
        return-object v0
    ''', flags=ACC_PUBLIC | ACC_STATIC)
    poster(f)
    return f


def poster(c):
    c.method('getDefaultVideoPoster', [], BMP, 2, '''
        invoke-static {}, Lcom/carnav/camry/Face;->blank()Landroid/graphics/Bitmap;
        move-result-object v0
        return-object v0
    ''')


def tube_class():
    t = ClassDef(TUBE, 'Landroid/webkit/WebViewClient;')
    t.field('ua', STR, ACC_PUBLIC | ACC_STATIC)
    t.field('clean', 'I', ACC_PUBLIC | ACC_STATIC)
    t.method('<init>', [], 'V', 1, '''
        invoke-direct {p0}, Landroid/webkit/WebViewClient;-><init>()V
        return-void
    ''')
    t.method('shouldInterceptRequest', [WV, STR], WRR, 4, '''
        invoke-static {p2}, Lcom/carnav/camry/Tube;->ad(Ljava/lang/String;)Landroid/webkit/WebResourceResponse;
        move-result-object v0
        if-nez v0, :done
        invoke-static {p2}, Lcom/carnav/camry/Tube;->embed(Ljava/lang/String;)Landroid/webkit/WebResourceResponse;
        move-result-object v0
        :done
        return-object v0
    ''')
    t.method('onPageFinished', [WV, STR], 'V', 5, '''
        invoke-static {p1}, Lcom/carnav/camry/Tube;->skip(Landroid/webkit/WebView;)V
        return-void
    ''')
    t.method('skip', [WV], 'V', 3, '''
        sget v0, Lcom/carnav/camry/Tube;->clean:I
        if-eqz v0, :done
        const-string v0, "%s"
        const/4 v1, 0
        invoke-virtual {p0, v0, v1}, Landroid/webkit/WebView;->evaluateJavascript(Ljava/lang/String;Landroid/webkit/ValueCallback;)V
        :done
        return-void
    ''' % SKIP, flags=ACC_PUBLIC | ACC_STATIC)
    # the address without what follows its question mark is looked at: a page may carry another address in there
    t.method('ad', [STR], WRR, 7, '''
        :try_s
        sget v0, Lcom/carnav/camry/Tube;->clean:I
        if-eqz v0, :pass
        if-eqz p0, :pass
        move-object v1, p0
        const/16 v0, 0x3f
        invoke-virtual {p0, v0}, Ljava/lang/String;->indexOf(I)I
        move-result v0
        if-ltz v0, :whole
        const/4 v2, 0
        invoke-virtual {p0, v2, v0}, Ljava/lang/String;->substring(II)Ljava/lang/String;
        move-result-object v1
        :whole
%s        goto :pass
        :no
        const-string v3, ""
        const-string v2, "/ad_status.js"
        invoke-virtual {v1, v2}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
        move-result v2
        if-eqz v2, :empty
        const-string v3, "window.google_ad_status=1;"
        :empty
        const-string v4, "UTF-8"
        invoke-virtual {v3, v4}, Ljava/lang/String;->getBytes(Ljava/lang/String;)[B
        move-result-object v3
        new-instance v2, Ljava/io/ByteArrayInputStream;
        invoke-direct {v2, v3}, Ljava/io/ByteArrayInputStream;-><init>([B)V
        new-instance v0, Landroid/webkit/WebResourceResponse;
        const-string v3, "application/javascript"
        invoke-direct {v0, v3, v4, v2}, Landroid/webkit/WebResourceResponse;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/io/InputStream;)V
        :try_e
        return-object v0
        :pass
        const/4 v0, 0
        return-object v0
        :h
        move-exception v0
        const/4 v0, 0
        return-object v0
        .catchall {:try_s .. :try_e} :h
    ''' % ''.join('''        const-string v2, "%s"
        invoke-virtual {v1, v2}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z
        move-result v2
        if-nez v2, :no
''' % a for a in AD_SERVERS), flags=ACC_PUBLIC | ACC_STATIC)
    t.method('embed', [STR], WRR, 10, '''
        :try_s
        const-string v0, "https://www.youtube.com/embed/"
        invoke-virtual {p0, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-eqz v0, :pass
        new-instance v0, Ljava/net/URL;
        invoke-direct {v0, p0}, Ljava/net/URL;-><init>(Ljava/lang/String;)V
        invoke-virtual {v0}, Ljava/net/URL;->openConnection()Ljava/net/URLConnection;
        move-result-object v0
        check-cast v0, Ljava/net/HttpURLConnection;
        const/16 v1, 12000
        invoke-virtual {v0, v1}, Ljava/net/HttpURLConnection;->setConnectTimeout(I)V
        invoke-virtual {v0, v1}, Ljava/net/HttpURLConnection;->setReadTimeout(I)V
        const-string v1, "Referer"
        const-string v2, "https://com.othio.rihla.lite/"
        invoke-virtual {v0, v1, v2}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
        const-string v1, "Accept-Language"
        const-string v2, "ar,en;q=0.8"
        invoke-virtual {v0, v1, v2}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
        sget-object v2, Lcom/carnav/camry/Tube;->ua:Ljava/lang/String;
        if-eqz v2, :asked
        const-string v1, "User-Agent"
        invoke-virtual {v0, v1, v2}, Ljava/net/HttpURLConnection;->setRequestProperty(Ljava/lang/String;Ljava/lang/String;)V
        :asked
        invoke-virtual {v0}, Ljava/net/HttpURLConnection;->getResponseCode()I
        move-result v1
        const/16 v2, 200
        if-ne v1, v2, :pass
        invoke-virtual {v0}, Ljava/net/HttpURLConnection;->getInputStream()Ljava/io/InputStream;
        move-result-object v1
        new-instance v2, Ljava/io/ByteArrayOutputStream;
        invoke-direct {v2}, Ljava/io/ByteArrayOutputStream;-><init>()V
        const/16 v3, 16384
        new-array v3, v3, [B
        :read
        invoke-virtual {v1, v3}, Ljava/io/InputStream;->read([B)I
        move-result v4
        if-lez v4, :all
        const/4 v5, 0
        invoke-virtual {v2, v3, v5, v4}, Ljava/io/ByteArrayOutputStream;->write([BII)V
        goto :read
        :all
        invoke-virtual {v1}, Ljava/io/InputStream;->close()V
        const-string v3, "UTF-8"
        invoke-virtual {v2, v3}, Ljava/io/ByteArrayOutputStream;->toString(Ljava/lang/String;)Ljava/lang/String;
        move-result-object v2
        const-string v4, "<script"
        invoke-virtual {v2, v4}, Ljava/lang/String;->indexOf(Ljava/lang/String;)I
        move-result v4
        if-ltz v4, :pass
        new-instance v5, Ljava/lang/StringBuilder;
        invoke-direct {v5}, Ljava/lang/StringBuilder;-><init>()V
        const/4 v6, 0
        invoke-virtual {v2, v6, v4}, Ljava/lang/String;->substring(II)Ljava/lang/String;
        move-result-object v6
        invoke-virtual {v5, v6}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
        const-string v6, "<script>%s</script>"
        invoke-virtual {v5, v6}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
        sget v6, Lcom/carnav/camry/Tube;->clean:I
        if-eqz v6, :rest
        const-string v6, "<script>%s</script>"
        invoke-virtual {v5, v6}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
        :rest
        invoke-virtual {v2, v4}, Ljava/lang/String;->substring(I)Ljava/lang/String;
        move-result-object v6
        invoke-virtual {v5, v6}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
        invoke-virtual {v5}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v5
        invoke-virtual {v5, v3}, Ljava/lang/String;->getBytes(Ljava/lang/String;)[B
        move-result-object v5
        new-instance v6, Ljava/io/ByteArrayInputStream;
        invoke-direct {v6, v5}, Ljava/io/ByteArrayInputStream;-><init>([B)V
        new-instance v7, Landroid/webkit/WebResourceResponse;
        const-string v8, "text/html"
        invoke-direct {v7, v8, v3, v6}, Landroid/webkit/WebResourceResponse;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/io/InputStream;)V
        :try_e
        return-object v7
        :pass
        const/4 v0, 0
        return-object v0
        :h
        move-exception v0
        const/4 v0, 0
        return-object v0
        .catchall {:try_s .. :try_e} :h
    ''' % (POLY, SKIP), flags=ACC_PUBLIC | ACC_STATIC)
    return t
