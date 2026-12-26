using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;
class Uninstall{
#if ZEN
    const string Version="2.0.2",Id="PolymirEclipse200";
#else
    const string Version="1.0.6",Id="PolymirEclipse106";
#endif
    [STAThread] static void Main(){
#if ZEN
        var root=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Uninstall\"+Id,"InstallLocation",null) as string;
        if(String.IsNullOrEmpty(root))return;
#else
        var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Polymir Eclipse",Version);
#endif
        if(!String.Equals(root,Path.GetDirectoryName(Application.ExecutablePath),StringComparison.OrdinalIgnoreCase))return;
        if(MessageBox.Show("Удалить Polymir Eclipse "+Version+"? Данные профиля останутся.","Polymir",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
        try{
            var manifest=System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream("Files");
            using(var reader=new StreamReader(manifest)){
                string file;
                while((file=reader.ReadLine())!=null){
                    string path=Path.GetFullPath(Path.Combine(root,file));
                    if(!path.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
                    if(File.Exists(path))File.Delete(path);
                }
            }
            foreach(var folder in new[]{Environment.SpecialFolder.DesktopDirectory,Environment.SpecialFolder.Programs}){
                string link=Path.Combine(Environment.GetFolderPath(folder),"Polymir Eclipse.lnk");
                if(File.Exists(link)){
                    dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                    if(String.Equals(shell.CreateShortcut(link).TargetPath,Path.Combine(root,"Polymir.exe"),StringComparison.OrdinalIgnoreCase))File.Delete(link);
                }
            }
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\"+Id,false);
            MessageBox.Show("Браузер удалён. Пустые каталоги и программа удаления могут остаться в папке установки.");
        }catch(Exception e){MessageBox.Show("Закройте браузер и повторите удаление. "+e.Message);}
    }
}
