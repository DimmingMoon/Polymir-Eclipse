using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Win32;
class Uninstall{
    [STAThread] static void Main(){
        var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Polymir Eclipse","1.0.6");
        if(!String.Equals(root,Path.GetDirectoryName(Application.ExecutablePath),StringComparison.OrdinalIgnoreCase))return;
        if(MessageBox.Show("Удалить Polymir Eclipse 1.0.6? Данные профиля останутся.","Polymir",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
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
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\PolymirEclipse106",false);
            MessageBox.Show("Браузер удалён. Пустые каталоги и программа удаления могут остаться в папке установки.");
        }catch(Exception e){MessageBox.Show("Закройте браузер и повторите удаление. "+e.Message);}
    }
}
