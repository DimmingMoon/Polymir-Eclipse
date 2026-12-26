package app.polymir.eclipse;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import android.graphics.Bitmap;
import android.net.Uri;
import org.json.*;
import java.util.*;
import java.io.*;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebStorageCompat;
import androidx.webkit.Profile;

public class MainActivity extends Activity {
    private final Map<Integer,WebView> pages = new HashMap<>();
    private WebView shell, active;
    private FrameLayout stack;
    private final Map<Integer,String> profiles=new HashMap<>();
    volatile Set<String> ads=Collections.emptySet(),except=Collections.emptySet();
    private Tools tools;
    private android.widget.Button curtain;
    private volatile boolean block=true;
    private boolean multi,exchanging,privateShown,passwordPrompts=true;
    private int zoom=100,generation;
    private String pair="";
    void update(String json){
        if(!isDestroyed())shell.evaluateJavascript("window.update("+json+")",null);
    }
    private void drop(int id){
        WebView w=pages.remove(id);
        if(w==null)return;
        if(active==w)active=null;
        String name=profiles.remove(id);
        Profile profile=name==null?null:WebViewCompat.getProfile(w);
        w.stopLoading();
        stack.removeView(w);
        w.destroy();
        if(profile!=null){
            // WebView can retain a profile until process exit. Purge its data independently.
            if(WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)){
                WebStorageCompat.deleteBrowsingData(profile.getWebStorage(),()->{
                    android.util.Log.i("Polymir","Private browsing data cleared");
                    deleteProfile(name);
                });
            }else{
                profile.getWebStorage().deleteAllData();
                profile.getCookieManager().removeAllCookies(done->deleteProfile(name));
            }
        }
    }
    private void deleteProfile(String name){
        try{ProfileStore.getInstance().deleteProfile(name);}
        catch(IllegalStateException e){android.util.Log.i("Polymir","Profile container cleanup deferred to restart");}
    }
    private void syncState(String error){
        Map<String,Object> info=new HashMap<>();
        info.put("connected",!pair.isEmpty());info.put("error",error);
        update("{sync:"+new JSONObject(info)+"}");
    }
    private void exchange(String code,JSONObject snapshot){
        if(exchanging||code.isEmpty())return;
        exchanging=true;
        int epoch=generation;
        new Thread(()->{
            try{
                JSONObject result=LocalSync.exchange(code,snapshot);
                runOnUiThread(()->{
                    exchanging=false;
                    if(epoch!=generation||isDestroyed())return;
                    pair=code;
                    getPreferences(0).edit().putString("pair",code).apply();
                    syncState("");
                    update("{peer:"+result+"}");
                });
            }catch(Exception e){
                runOnUiThread(()->{exchanging=false;if(epoch==generation)syncState("Нет связи. Проверьте код, сеть, время и доступ к ПК.");});
            }
        }).start();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        tools=new Tools(this);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff080808);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        stack=new FrameLayout(this);
        root.addView(stack);
        curtain=new android.widget.Button(this);
        curtain.setText("Разблокировать Polymir");
        curtain.setBackgroundColor(0xff101010);
        curtain.setVisibility(View.GONE);
        curtain.setOnClickListener(v->tools.authenticate(true));
        root.addView(curtain,new FrameLayout.LayoutParams(-1,-1));
        shell=new WebView(this);
        shell.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        multi=WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
        if(multi)for(String name:ProfileStore.getInstance().getAllProfileNames()){
            if(name.startsWith("PolymirPrivate_")&&!profiles.containsValue(name))deleteProfile(name);
        }
        pair=getPreferences(0).getString("pair","");
        new Thread(()->{
            Set<String> loaded=new HashSet<>();
            File custom=new File(getFilesDir(),"filters.txt");
            try(BufferedReader br=new BufferedReader(new InputStreamReader(custom.isFile()?new FileInputStream(custom):getAssets().open("ads.txt")))){
                String line;
                while((line=br.readLine())!=null)if(!line.isEmpty()&&!line.startsWith("#"))loaded.add(line);
                ads=loaded;
                runOnUiThread(()->{if(!isDestroyed()&&shell.getProgress()==100)update("{rules:"+ads.size()+"}");});
            }catch(IOException e){android.util.Log.e("Polymir","Filter unavailable");}
        }).start();
        stack.addView(shell);
        setContentView(root);
        shell.setBackgroundColor(0xff080808);
        shell.getSettings().setJavaScriptEnabled(true);
        shell.getSettings().setDomStorageEnabled(true);
        shell.getSettings().setBlockNetworkLoads(true);
        shell.getSettings().setAllowContentAccess(false);
        shell.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
        });
        shell.addJavascriptInterface(new Bridge(),"Android");
        shell.loadUrl("file:///android_asset/index.html");
        getOnBackPressedDispatcherIfAvailable();
    }
    private void getOnBackPressedDispatcherIfAvailable(){
        if(android.os.Build.VERSION.SDK_INT>=33){
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::back);
        }
    }
    @Override public void onBackPressed(){back();}
    private void back(){
        if(tools.locked){moveTaskToBack(true);return;}
        shell.evaluateJavascript("if(menu||locked||current.url||localTabs().length>1||!document.querySelector('#findbar').hidden){act('back');true}else{false}",
            value->{if("false".equals(value))moveTaskToBack(true);});
    }
    private class Bridge {
        @JavascriptInterface public void send(String raw){
            runOnUiThread(()->{
                try{command(new JSONObject(raw));}
                catch(JSONException e){android.util.Log.w("Polymir","Invalid UI command",e);}
            });
        }
    }
    private static boolean site(String url){
        if(url==null)return false;
        Uri u=Uri.parse(url);
        return ("https".equals(u.getScheme())||"http".equals(u.getScheme()))&&u.getHost()!=null;
    }
    private void status(int id,WebView w,boolean loading,String error){
        if(pages.get(id)!=w||!site(w.getUrl()))return;
        Map<String,Object> d=new HashMap<>();
        d.put("id",id);d.put("url",w.getUrl());d.put("loading",loading);
        d.put("title",w.getTitle()==null?"":w.getTitle());
        if(error!=null)d.put("error",error);
        shell.evaluateJavascript("window.update("+new JSONObject(d)+")",null);
    }
    private void configureAutofill(WebView page,boolean secret){
        page.setImportantForAutofill(passwordPrompts&&!secret
            ?View.IMPORTANT_FOR_AUTOFILL_YES:View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    }
    private WebView create(int id,boolean secret){
        WebView w=new WebView(this);
        if(secret){
            String name="PolymirPrivate_"+UUID.randomUUID();
            try{
                if(!multi)throw new IllegalStateException();
                WebViewCompat.setProfile(w,name);
                profiles.put(id,name);
            }catch(RuntimeException e){
                w.destroy();
                update("{id:"+id+",error:'Изолированный профиль недоступен. Обновите Android System WebView.'}");
                return null;
            }
        }
        pages.put(id,w);
        w.setVisibility(View.GONE);
        stack.addView(w);
        tools.attach(w,id,secret);
        WebSettings settings=w.getSettings();
        settings.setTextZoom(zoom);
        if(secret){
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        }
        configureAutofill(w,secret);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setWebViewClient(new WebViewClient(){
            volatile String top="";
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String host=r.getUrl().getHost();
                if(host==null)return null;
                host=host.toLowerCase(Locale.ROOT);
                if(r.isForMainFrame()){top=host;return null;}
                if(!block||except.contains(top))return null;
                while(host.contains(".")){
                    if(ads.contains(host)){
                        runOnUiThread(()->update("{blocked:1}"));
                        return new WebResourceResponse("text/plain","utf-8",new ByteArrayInputStream(new byte[0]));
                    }
                    host=host.substring(host.indexOf('.')+1);
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                return !site(r.getUrl().toString());
            }
            private boolean failed;
            @Override public void onPageStarted(WebView v,String url,Bitmap favicon){failed=false;status(id,v,true,"");}
            @Override public void onPageFinished(WebView v,String url){
                if(!failed)status(id,v,false,null);
            }
            @Override public void doUpdateVisitedHistory(WebView v,String url,boolean reload){status(id,v,v.getProgress()<100,null);}
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
                if(r.isForMainFrame()){failed=true;status(id,v,false,e.getDescription().toString());}
            }
        });
        w.setWebChromeClient(new WebChromeClient(){
            @Override public void onReceivedIcon(WebView v,Bitmap icon){
                if(secret||icon==null||pages.get(id)!=v||!site(v.getUrl()))return;
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                Bitmap.createScaledBitmap(icon,32,32,true).compress(Bitmap.CompressFormat.PNG,100,out);
                Map<String,Object> d=new HashMap<>();
                d.put("id",id);d.put("iconUrl",v.getUrl());
                d.put("favicon","data:image/png;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP));
                update(new JSONObject(d).toString());
            }
            @Override public void onReceivedTitle(WebView v,String title){status(id,v,v.getProgress()<100,null);}
        });
        return w;
    }
    private final java.util.concurrent.ExecutorService iconPool=java.util.concurrent.Executors.newFixedThreadPool(3);
    private void quickAsset(JSONObject message){
        JSONObject result=new JSONObject();
        java.net.HttpURLConnection conn=null;
        try{
            result.put("quickAsset",message.getInt("request"));
            java.net.URL url=new java.net.URL(message.getString("resource"));
            if(!("https".equals(url.getProtocol())||"http".equals(url.getProtocol()))||
               url.getUserInfo()!=null||!(url.getProtocol()+"://"+url.getAuthority()).equals(message.getString("origin")))return;
            conn=(java.net.HttpURLConnection)url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(5000);conn.setReadTimeout(5000);
            conn.setRequestProperty("Cookie","");
            int status=conn.getResponseCode();
            if(status>=300&&status<400&&conn.getHeaderField("Location")!=null){
                result.put("redirect",new java.net.URL(url,conn.getHeaderField("Location")).toString());
                return;
            }
            if(status!=200||conn.getContentType()==null)return;
            String mime=conn.getContentType().split(";")[0].trim().toLowerCase(Locale.ROOT);
            boolean html="text/html".equals(mime);
            if(!html&&!mime.startsWith("image/")&&!"application/octet-stream".equals(mime))return;
            int limit=html?98304:524288;
            try(InputStream in=conn.getInputStream();ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buffer=new byte[8192];
                while(data.size()<limit){
                    int n=in.read(buffer,0,Math.min(buffer.length,limit-data.size()));
                    if(n<0)break;
                    data.write(buffer,0,n);
                }
                result.put("mime",mime);
                result.put("bytes",android.util.Base64.encodeToString(data.toByteArray(),android.util.Base64.NO_WRAP));
            }
        }catch(Exception ignored){}finally{
            if(conn!=null)conn.disconnect();
            runOnUiThread(()->update(result.toString()));
        }
    }
    private void command(JSONObject msg)throws JSONException{
        int id=msg.optInt("id");
        WebView w=pages.get(id);
        switch(msg.getString("type")){
            case "quickAsset":iconPool.execute(()->quickAsset(msg));break;
            case "prefs":
                JSONObject prefs=msg.getJSONObject("prefs");
                block=prefs.getBoolean("block");zoom=prefs.getInt("zoom");
                JSONArray list=prefs.getJSONArray("except");
                Set<String> names=new HashSet<>();
                for(int i=0;i<list.length();i++)names.add(list.getString(i));
                except=names;
                boolean enabled=prefs.optBoolean("passwordPrompts",true);
                if(passwordPrompts&&!enabled){
                    android.view.autofill.AutofillManager manager=getSystemService(android.view.autofill.AutofillManager.class);
                    if(manager!=null)manager.cancel();
                }
                passwordPrompts=enabled;
                for(Map.Entry<Integer,WebView> entry:pages.entrySet()){
                    entry.getValue().getSettings().setTextZoom(zoom);
                    configureAutofill(entry.getValue(),profiles.containsKey(entry.getKey()));
                }
                update("{canPrivate:"+multi+",rules:"+ads.size()+"}");
                break;
            case "syncInit":syncState("");break;
            case "syncStart":exchange(msg.optString("code",pair).trim(),msg.getJSONObject("snapshot"));break;
            case "syncStop":
                generation++;pair="";getPreferences(0).edit().remove("pair").apply();syncState("");break;
            case "go":
                String url=msg.getString("url");
                if(site(url)){if(w==null)w=create(id,msg.optBoolean("secret"));if(w!=null)w.loadUrl(url);}
                break;
            case "layout":
                privateShown=msg.optBoolean("privateTab");
                if(profiles.containsKey(id)||msg.optBoolean("privateTab")||msg.optBoolean("vault"))getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                JSONObject r=msg.optJSONObject("rect");
                if(active!=null&&(w!=active||r==null)){active.setVisibility(View.GONE);active.onPause();active=null;}
                if(w!=null&&r!=null){
                    float scale=getResources().getDisplayMetrics().density;
                    int height=Math.max(1,Math.min(stack.getHeight(),Math.round(r.getInt("height")*scale)));
                    w.setLayoutParams(new FrameLayout.LayoutParams(-1,height,Gravity.TOP));
                    w.setVisibility(View.VISIBLE);w.onResume();active=w;
                }
                break;
            case "drop":
                drop(id);
                break;
            case "back":
                if(w!=null&&w.canGoBack())w.goBack();else shell.evaluateJavascript("act('home')",null);
                break;
            case "forward":if(w!=null&&w.canGoForward())w.goForward();break;
            case "reload":if(w!=null)w.reload();break;
            default:tools.command(msg,w);
        }
    }
    void unlockView(){curtain.setVisibility(View.GONE);stack.setVisibility(View.VISIBLE);if(active!=null)active.onResume();}
    @Override protected void onActivityResult(int request,int result,android.content.Intent data){
        super.onActivityResult(request,result,data);tools.result(request,result,data);
    }
    @Override protected void onPause(){
        if(active!=null)active.onPause();
        shell.evaluateJavascript("window.polymirLock?.()",null);
        if(!tools.asking&&(privateShown||!profiles.isEmpty())&&getPreferences(0).getBoolean("guard",false)){
            tools.locked=true;stack.setVisibility(View.INVISIBLE);curtain.setVisibility(View.VISIBLE);
        }
        super.onPause();
    }
    @Override protected void onResume(){
        super.onResume();
        if(tools.locked)tools.authenticate(true);else if(active!=null)active.onResume();
    }
    @Override protected void onDestroy(){
        iconPool.shutdownNow();
        for(int id:new ArrayList<>(pages.keySet()))drop(id);
        stack.removeAllViews();shell.destroy();super.onDestroy();
    }
}
