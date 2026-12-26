package app.polymir.eclipse;

import android.app.*;
import android.content.*;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.net.Uri;
import android.database.Cursor;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;
import com.google.zxing.integration.android.*;

class Tools {
    final MainActivity a;
    final android.content.SharedPreferences prefs;
    final DownloadManager downloads;
    boolean locked,asking;
    Tools(MainActivity activity){
        a=activity;prefs=a.getPreferences(0);
        downloads=a.getSystemService(DownloadManager.class);
    }
    void emit(String key,Object value){
        Map<String,Object> obj=new HashMap<>();obj.put(key,value);
        a.runOnUiThread(()->a.update(new JSONObject(obj).toString()));
    }
    void attach(WebView w,int id,boolean secret){
        w.setFindListener((i,count,done)->{if(done)a.update("{id:"+id+",found:"+count+",index:"+(count==0?0:i+1)+"}");});
        w.setOnScrollChangeListener((v,x,y,oldX,oldY)->{
            if(!secret&&y!=oldY){
                double height=w.getContentHeight()*w.getScale()-w.getHeight();
                if(height>0&&w.getUrl()!=null)a.update("{id:"+id+",progress:"+(y/height)+",urlAt:"+JSONObject.quote(w.getUrl())+"}");
            }
        });
        if(!secret)w.setDownloadListener((url,ua,disposition,mime,size)->{
            if(!URLUtil.isHttpUrl(url)&&!URLUtil.isHttpsUrl(url))return;
            String name=URLUtil.guessFileName(url,disposition,mime).replaceAll("[^\\p{L}\\p{N}_. -]","_");
            new AlertDialog.Builder(a).setTitle("Скачать файл?").setMessage(name+"\n"+Uri.parse(url).getHost())
             .setNegativeButton("Отмена",null).setPositiveButton("Скачать",(d,k)->{
                try{
                    DownloadManager.Request r=new DownloadManager.Request(Uri.parse(url)).setTitle(name)
                      .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    if(Build.VERSION.SDK_INT>=29)r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,name);
                    long key=downloads.enqueue(r);
                    emit("notice","Загрузка началась");list();
                }catch(Exception e){emit("notice","Не удалось начать загрузку");}
             }).show();
        });
        w.setOnLongClickListener(v->{
            String link=w.getHitTestResult().getExtra();
            if(link==null||(!URLUtil.isHttpUrl(link)&&!URLUtil.isHttpsUrl(link)))return false;
            new AlertDialog.Builder(a).setTitle(Uri.parse(link).getHost()).setItems(new String[]{"Открыть в новой вкладке","Копировать ссылку"},(d,i)->{
                if(i==0)a.update("{action:'"+(secret?"privatePopup":"popup")+"',url:"+JSONObject.quote(link)+"}");
                else a.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("URL",link));
            }).show();return true;
        });
    }
    void list(){
        try(Cursor c=downloads.query(new DownloadManager.Query())){
            while(c.moveToNext()){
                int status=c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                Map<String,Object> d=new HashMap<>();
                d.put("key","m"+c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)));
                d.put("name",c.getString(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TITLE)));
                d.put("size",c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
                d.put("bytes",c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                d.put("state",status==8?"completed":status==16?"interrupted":"progressing");
                emit("transfer",d);
            }
        }catch(Exception ignored){}
    }
    String vault(String blob)throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        String alias="PolymirVault1";
        if(!ks.containsAlias(alias)){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            gen.generateKey();
        }
        Key key=ks.getKey(alias,null);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        if(blob==null){
            String encoded=prefs.getString("vault1","");
            if(encoded.isEmpty())return "";
            byte[] bytes=Base64.decode(encoded,Base64.NO_WRAP);
            cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Arrays.copyOf(bytes,12)));
            return new String(cipher.doFinal(bytes,12,bytes.length-12),StandardCharsets.UTF_8);
        }
        cipher.init(Cipher.ENCRYPT_MODE,key);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        out.write(cipher.getIV());out.write(cipher.doFinal(blob.getBytes(StandardCharsets.UTF_8)));
        if(!prefs.edit().putString("vault1",Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP)).commit())throw new IOException();
        return "";
    }
    void filters(){
        new Thread(()->{
            try{
                HttpURLConnection con=(HttpURLConnection)new URL("https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt").openConnection();
                con.setConnectTimeout(12000);con.setReadTimeout(18000);con.setInstanceFollowRedirects(false);
                if(con.getResponseCode()!=200)throw new IOException();
                Set<String> hosts=new HashSet<>();
                try(BufferedReader br=new BufferedReader(new InputStreamReader(con.getInputStream()))){
                    String s;
                    while((s=br.readLine())!=null)if(s.length()<256&&!s.startsWith("#")&&s.contains("."))hosts.add(s);
                }
                if(hosts.size()<30000||!hosts.contains("googlesyndication.com"))throw new IOException();
                File temp=new File(a.getFilesDir(),"filters.tmp");
                try(BufferedWriter writer=new BufferedWriter(new FileWriter(temp))){
                    for(String host:hosts){writer.write(host);writer.newLine();}
                }
                if(!temp.renameTo(new File(a.getFilesDir(),"filters.txt")))throw new IOException();
                a.ads=hosts;emit("rules",hosts.size());emit("filterAt",System.currentTimeMillis());
            }catch(Exception e){emit("notice","Оставлен предыдущий фильтр");}
        }).start();
    }
    void authenticate(boolean enable){
        if(asking)return;
        if(Build.VERSION.SDK_INT<29){emit("notice","Нужен Android 10 или новее");return;}
        asking=true;
        new android.hardware.biometrics.BiometricPrompt.Builder(a).setTitle("Polymir · приватные вкладки")
          .setDeviceCredentialAllowed(true).build().authenticate(new CancellationSignal(),a.getMainExecutor(),
          new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
            @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult r){
                asking=false;locked=false;prefs.edit().putBoolean("guard",enable).apply();emit("guard",enable);a.unlockView();
            }
            @Override public void onAuthenticationError(int code,CharSequence reason){asking=false;emit("notice",reason.toString());}
          });
    }
    void result(int request,int result,Intent data){
        IntentResult qr=IntentIntegrator.parseActivityResult(request,result,data);
        if(qr!=null){if(qr.getContents()!=null)emit("scanResult",qr.getContents());return;}
        if((request!=101&&request!=102)||result!=Activity.RESULT_OK||data==null)return;
        try(InputStream in=a.getContentResolver().openInputStream(data.getData())){
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buf=new byte[8192];int n;
            while((n=in.read(buf))!=-1){if(bytes.size()+n>10000000)throw new IOException();bytes.write(buf,0,n);}
            String value=request==101?Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP):bytes.toString("UTF-8");
            a.update("{picked:'"+(request==101?"wall":"marks")+"',data:"+JSONObject.quote(value)+"}");
        }catch(Exception e){emit("notice","Файл не прочитан. Предел 10 МБ.");}
    }
    void release(JSONObject msg){
        new Thread(()->{
            File temp=null;
            try{
                JSONObject file=msg.optJSONObject("file");
                String address=file==null?msg.getString("url"):file.getString("url");
                int limit=file==null?65536:file.getInt("size");
                if(!address.startsWith("https://")||limit<1||limit>450000000)throw new IOException();
                HttpURLConnection con=(HttpURLConnection)new URL(address).openConnection();
                con.setConnectTimeout(12000);con.setReadTimeout(20000);con.setInstanceFollowRedirects(false);
                if(con.getResponseCode()!=200)throw new IOException();
                temp=File.createTempFile("update-",".tmp",a.getCacheDir());
                MessageDigest digest=MessageDigest.getInstance("SHA-256");
                int length=0;
                try(InputStream in=con.getInputStream();FileOutputStream out=new FileOutputStream(temp)){
                    byte[] buf=new byte[32768];int n;
                    while((n=in.read(buf))!=-1){
                        length+=n;if(length>limit)throw new IOException();
                        digest.update(buf,0,n);out.write(buf,0,n);
                    }
                }
                if(file==null){
                    String text=new String(java.nio.file.Files.readAllBytes(temp.toPath()),StandardCharsets.UTF_8);
                    if(text.isEmpty())throw new IOException();
                    a.runOnUiThread(()->a.update("{channel:"+JSONObject.quote(address)+",manifest:"+JSONObject.quote(text)+"}"));
                    return;
                }
                String hash=String.format(Locale.ROOT,"%064x",new java.math.BigInteger(1,digest.digest()));
                if(length!=limit||!hash.equals(file.getString("sha256")))throw new IOException();
                if(Build.VERSION.SDK_INT<29){emit("releaseStatus","На Android 8–9 установите APK вручную с компьютера.");return;}
                ContentValues values=new ContentValues();
                values.put("_display_name",file.getString("file"));
                values.put("mime_type","application/vnd.android.package-archive");
                values.put("is_pending",1);
                ContentResolver cr=a.getContentResolver();
                Uri target=cr.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
                if(target==null)throw new IOException();
                try(OutputStream out=cr.openOutputStream(target)){
                    java.nio.file.Files.copy(temp.toPath(),out);
                }catch(Exception e){cr.delete(target,null,null);throw e;}
                values.clear();values.put("is_pending",0);cr.update(target,values,null,null);
                emit("releaseStatus","APK проверен. Откройте его в загрузках для установки.");
            }catch(Exception e){emit("releaseStatus","Не удалось получить или проверить обновление.");}
            finally{if(temp!=null)temp.delete();}
        }).start();
    }
    void command(JSONObject msg,WebView w){
        try{
            switch(msg.getString("type")){
                case "manifest":case "getRelease":release(msg);break;
                case "scan":new IntentIntegrator(a).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE).setPrompt("Наведите камеру на код Polymir").setBeepEnabled(false).initiateScan();break;
                case "guard":authenticate(msg.optBoolean("enable"));break;
                case "guardState":emit("guard",prefs.getBoolean("guard",false));break;
                case "haptic":a.getWindow().getDecorView().performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);break;
                case "vaultRead":emit("vaultBlob",vault(null));break;
                case "vaultWrite":vault(msg.getString("blob"));emit("vaultSaved",true);break;
                case "file":
                    boolean wall=msg.optString("kind").equals("wall");
                    a.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(wall?"image/*":"text/*"),wall?101:102);break;
                case "downloadsDir":a.startActivity(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS));break;
                case "listDownloads":list();break;
                case "transfer":if("cancel".equals(msg.optString("op")))downloads.remove(Long.parseLong(msg.getString("key").substring(1)));break;
                case "filterUpdate":filters();break;
                case "findText":
                    if(w==null)break;
                    if(msg.optString("text").isEmpty())w.clearMatches();
                    else if(msg.optBoolean("next"))w.findNext(!msg.optBoolean("prev"));
                    else w.findAllAsync(msg.getString("text"));break;
                case "resumePosition":
                    if(w!=null&&msg.optString("url").equals(w.getUrl()))w.scrollTo(0,(int)(Math.min(1,Math.max(0,msg.getDouble("value")))*(w.getContentHeight()*w.getScale()-w.getHeight())));
                    break;
            }
        }catch(Exception e){emit("notice","Операция недоступна на устройстве");}
    }
}
