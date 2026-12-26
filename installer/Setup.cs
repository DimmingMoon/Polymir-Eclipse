using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Win32;

#if ZEN
partial class Setup {
#else
class Setup : Form {
#endif
#if ZEN
    const string Version="2.0.2";
    const string Prefix="Polymir-Rust/";
    const string Title="Polymir Eclipse 2";
    const string Reg=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\PolymirEclipse200";
    const string RequiredFile="WebView2Loader.dll";
#else
    const string RequiredFile=@"resources\app\main.js";
    const string Version="1.0.6";
    const string Prefix="Polymir-1.0/";
    const string Title="Polymir Eclipse";
    const string Reg=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\PolymirEclipse106";
#endif
    static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","Polymir Eclipse");
#if ZEN
    static readonly string Previous=RegisteredDirectory();
    static string Dest=Previous??Path.Combine(Root,"Browser");
#else
    static readonly string Dest=Path.Combine(Root,Version);
#endif
    static string Exe{get{return Path.Combine(Dest,"Polymir.exe");}}
    static readonly string Link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Polymir Eclipse.lnk");
    static readonly string Desktop=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Polymir Eclipse.lnk");
#if !ZEN
    readonly Button go=new Button();
    readonly Label message=new Label();
    readonly CheckBox desktop=new CheckBox();
    readonly ProgressBar progress=new ProgressBar();
    bool installed;
    Setup(){
        Text=Title; BackColor=Color.FromArgb(16,25,37);ForeColor=Color.White;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen; FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=false; ClientSize=new Size(525,316);
        Font=new Font("Segoe UI",10);
        Controls.Add(new Label{Text="POLYMIR   /   ECLIPSE",Font=new Font("Segoe UI",19,FontStyle.Bold),Location=new Point(28,26),AutoSize=true});
        message.SetBounds(32,85,463,84);message.ForeColor=Color.Silver;
        message.Text="Windows x64    ·    "+Version+"\n\n"+Dest; Controls.Add(message);
        desktop.Text="Ярлык на рабочем столе";desktop.Checked=true;desktop.SetBounds(32,172,425,26);Controls.Add(desktop);
        progress.SetBounds(32,210,460,5);progress.Maximum=100;Controls.Add(progress);
        go.SetBounds(316,240,176,45);go.Text="Установить";go.BackColor=Color.FromArgb(255,146,114);go.ForeColor=Color.Black;
        go.FlatStyle=FlatStyle.Flat;go.Click+=Install;Controls.Add(go);
    }
#endif
    static void CheckPath(string name){
        if(!name.StartsWith(Prefix,StringComparison.Ordinal)||name.Contains("..")||name.Contains(":")||name.Contains("\\"))throw new InvalidDataException();
    }
    static void Extract(string target,Action<int> notify){
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("Payload"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
            int n=0;
            foreach(var e in zip.Entries){
                CheckPath(e.FullName);
                if(e.Name=="")continue;
                string path=Path.GetFullPath(Path.Combine(target,e.FullName.Substring(Prefix.Length)));
                if(!path.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                e.ExtractToFile(path);
                notify(++n*100/zip.Entries.Count);
            }
        }
        if(!File.Exists(Path.Combine(target,"Polymir.exe"))||!File.Exists(Path.Combine(target,RequiredFile)))throw new InvalidDataException();
    }
    static void Shortcut(string path){
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link=shell.CreateShortcut(path);
        link.TargetPath=Exe;link.IconLocation=Exe;
        link.WorkingDirectory=Dest;link.Save();
    }
#if !ZEN
    static void InstallFiles(bool createDesktop, Action<int> notify){
            if(!Directory.Exists(Dest)){
                string stage=Path.Combine(Root,"stage-"+Guid.NewGuid().ToString("N"));
                Extract(stage,notify);
                Directory.Move(stage,Dest);
            }
            if(!File.Exists(Exe))throw new IOException("Проверьте папку установки.");
            Shortcut(Link);if(createDesktop)Shortcut(Desktop);
            string uninstall=Path.Combine(Dest,"Uninstall.exe");
            using(var key=Registry.CurrentUser.CreateSubKey(Reg)){
                key.SetValue("DisplayName",Title);key.SetValue("DisplayVersion",Version);
                key.SetValue("DisplayIcon",Exe);
                key.SetValue("UninstallString","\""+uninstall+"\"");
            }
    }
    async void Install(object sender,EventArgs args){
        if(installed){Process.Start(Exe);Close();return;}
        go.Enabled=false;desktop.Enabled=false;ControlBox=false;
        try{
            message.Text="Распаковка браузера…";
            bool shortcut=desktop.Checked;
            await Task.Run(()=>InstallFiles(shortcut,v=>BeginInvoke((Action)(()=>progress.Value=v))));
            progress.Value=100;installed=true;go.Text="Запустить";message.Text="Polymir установлен. Закройте предыдущую версию перед запуском.";
        }catch(Exception e){message.Text=e.Message;}
        go.Enabled=true;ControlBox=true;
    }
#endif
    [STAThread] static int Main(string[] args){
        if(args.Length==1&&args[0]=="--install-user"){
            try{InstallFiles(!File.Exists(Exe)||File.Exists(Desktop),v=>{});return 0;}
            catch{return 1;}
        }
        if(args.Length==2&&args[0]=="--verify"){
            var dest=Path.GetFullPath(args[1]);
            if(Directory.Exists(dest))return 2;
#if ZEN
            return Verify(dest);
#else
            Extract(dest,v=>{});return 0;
#endif
        }
#if ZEN
        return RunWizard();
#else
        Application.EnableVisualStyles();Application.Run(new Setup());return 0;
#endif
    }
}
