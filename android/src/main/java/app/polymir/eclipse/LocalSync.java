package app.polymir.eclipse;

import android.util.Base64;
import org.json.JSONObject;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.*;
import java.net.*;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

final class LocalSync {
    static JSONObject exchange(String code,JSONObject snapshot)throws Exception{
        String[] parts=code.trim().split("\\s+");
        if(parts.length!=2||!parts[0].matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")||
            !parts[1].matches("[a-zA-Z0-9_-]{22}"))throw new IllegalArgumentException();
        InetAddress ip=InetAddress.getByName(parts[0]);
        if(!ip.isSiteLocalAddress()&&!ip.isLoopbackAddress())throw new IllegalArgumentException();
        SecretKeySpec key=new SecretKeySpec(Base64.decode(parts[1],Base64.URL_SAFE|Base64.NO_WRAP),"AES");
        byte[] iv=new byte[12];
        new SecureRandom().nextBytes(iv);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,iv));
        cipher.updateAAD("polymir-v1/android".getBytes(StandardCharsets.UTF_8));
        byte[] data=new JSONObject().put("time",System.currentTimeMillis()).put("snapshot",snapshot)
            .toString().getBytes(StandardCharsets.UTF_8);
        if(data.length>1048548)throw new IOException();
        HttpURLConnection conn=(HttpURLConnection)new URL("http",ip.getHostAddress(),47831,"/v1").openConnection(Proxy.NO_PROXY);
        try{
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(4000);conn.setReadTimeout(6000);
            conn.setRequestMethod("POST");conn.setDoOutput(true);conn.setUseCaches(false);
            conn.setRequestProperty("Content-Type","application/octet-stream");
            try(OutputStream out=conn.getOutputStream()){out.write(iv);out.write(cipher.doFinal(data));}
            if(conn.getResponseCode()!=200)throw new IOException();
            ByteArrayOutputStream result=new ByteArrayOutputStream();
            try(InputStream in=conn.getInputStream()){
                byte[] buf=new byte[8192];int count;
                while((count=in.read(buf))!=-1){
                    if(result.size()+count>1048576)throw new IOException();
                    result.write(buf,0,count);
                }
            }
            byte[] bytes=result.toByteArray();
            if(bytes.length<28)throw new IOException();
            cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Arrays.copyOf(bytes,12)));
            cipher.updateAAD("polymir-v1/pc".getBytes(StandardCharsets.UTF_8));
            JSONObject reply=new JSONObject(new String(cipher.doFinal(bytes,12,bytes.length-12),StandardCharsets.UTF_8));
            if(!reply.getString("nonce").equals(Base64.encodeToString(iv,Base64.NO_WRAP)))throw new IOException();
            return reply.getJSONObject("snapshot");
        }finally{conn.disconnect();}
    }
}
