using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

[assembly: AssemblyTitle("Установка Polymir Eclipse")]
[assembly: AssemblyProduct("Polymir Eclipse")]
[assembly: AssemblyVersion("2.0.2.0")]
[assembly: AssemblyFileVersion("2.0.2.0")]

partial class Setup {
    static string RegisteredDirectory(){
        using(var key=Registry.CurrentUser.OpenSubKey(Reg)){
            if(key!=null){
                string path=key.GetValue("InstallLocation") as string;
                if(!String.IsNullOrWhiteSpace(path)&&Path.IsPathRooted(path))return Path.GetFullPath(path);
            }
        }
        var original=Path.Combine(Root,"2.0.0");
        return File.Exists(Path.Combine(original,"Polymir.exe"))?original:null;
    }
    static string Destination(string path){
        var folder=Path.GetFullPath(path);
        if(String.Equals(folder,Previous,StringComparison.OrdinalIgnoreCase))return folder;
        if(Path.GetDirectoryName(folder)==null || (Directory.Exists(folder)&&Directory.GetFileSystemEntries(folder).Length>0))
            folder=Path.Combine(folder,"Polymir Eclipse");
        if(!String.Equals(folder,Previous,StringComparison.OrdinalIgnoreCase)&&Directory.Exists(folder)&&Directory.GetFileSystemEntries(folder).Length>0)
            throw new IOException("Эта папка занята. Выберите пустую папку для установки.");
        return folder;
    }
    void ShowFolder(){
        var label=Find<TextBlock>("Location");
        label.Text=Dest.Replace(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"%LOCALAPPDATA%");
        label.ToolTip=Dest;
    }
    void Browse(object sender,RoutedEventArgs args){
        using(var dialog=new System.Windows.Forms.FolderBrowserDialog()){
            dialog.Description="Выберите пустую папку или каталог для новой папки Polymir Eclipse";
            dialog.SelectedPath=Directory.Exists(Dest)?Dest:Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if(dialog.ShowDialog()!=System.Windows.Forms.DialogResult.OK)return;
            try{Dest=Destination(dialog.SelectedPath); ShowFolder();}
            catch(Exception e){MessageBox.Show(e.Message,"Папка установки",MessageBoxButton.OK,MessageBoxImage.Warning);}
        }
    }
    static void CheckFiles(string folder){
        using(var reader=new StreamReader(Resource("Checksums")))
        using(var hash=SHA256.Create()){
            string line;
            while((line=reader.ReadLine())!=null){
                string name=line.Substring(66);
                using(var file=File.OpenRead(Path.Combine(folder,name))){
                    string actual=BitConverter.ToString(hash.ComputeHash(file)).Replace("-","");
                    if(actual!=line.Substring(0,64))throw new InvalidDataException();
                }
            }
        }
    }

    // Replace only packaged files. Keep the profile and unrelated files untouched.
    static void Deploy(string target,Action<int> report) {
        string work=Path.Combine(Path.GetDirectoryName(target),"stage-"+Guid.NewGuid().ToString("N"));
        string fresh=Path.Combine(work,"new"), old=Path.Combine(work,"previous");
        bool keepBackup=false;
        try {
            Directory.CreateDirectory(fresh);
            Extract(fresh,n=>report(n*65/100));
            CheckFiles(fresh);
            report(70);
            if(!Directory.Exists(target)){
                Directory.Move(fresh,target);
            } else {
                if((File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Папка установки перенаправлена. Проверьте путь.");
                Directory.CreateDirectory(old);
                var replaced=new Stack<string>();
                try {
                    foreach(string src in Directory.GetFiles(fresh)){
                        string name=Path.GetFileName(src), dest=Path.Combine(target,name);
                        if(File.Exists(dest))File.Replace(src,dest,Path.Combine(old,name));
                        else File.Move(src,dest);
                        replaced.Push(name);
                    }
                } catch {
                    keepBackup=true;
                    foreach(string name in replaced){
                        string dest=Path.Combine(target,name), backup=Path.Combine(old,name);
                        if(File.Exists(backup))File.Replace(backup,dest,null);
                        else File.Delete(dest);
                    }
                    keepBackup=false;
                    throw;
                }
            }
            report(90);
        } finally {
            if(!keepBackup && Directory.Exists(work)){
                try{Directory.Delete(work,true);}catch(IOException){}catch(UnauthorizedAccessException){}
            }
        }
    }

    static bool installedHere;
    static void InstallFiles(bool createDesktop, Action<int> report){
        using(var mutex=new System.Threading.Mutex(false,"Local\\PolymirEclipseSetup200")){
            bool locked;
            try{locked=mutex.WaitOne(0);}catch(System.Threading.AbandonedMutexException){locked=true;}
            if(!locked)throw new IOException("Другая установка уже запущена.");
            try {
                using(var key=Registry.CurrentUser.OpenSubKey(Reg)){
                    System.Version installed;
                    if(key!=null&&System.Version.TryParse(key.GetValue("DisplayVersion") as string,out installed)&&installed>new System.Version(Version))
                        throw new IOException("Уже установлена более новая версия Polymir.");
                }
                foreach(var process in Process.GetProcessesByName("Polymir")){
                    using(process){
                        if(!process.HasExited && process.SessionId==Process.GetCurrentProcess().SessionId)
                            throw new IOException("Закройте все окна Polymir и повторите установку.");
                    }
                }
                if(!String.Equals(Dest,Previous,StringComparison.OrdinalIgnoreCase)&&Directory.Exists(Dest)&&Directory.GetFileSystemEntries(Dest).Length>0&&!installedHere)
                    throw new IOException("Папка уже занята. Выберите другую папку.");
                if(File.Exists(Exe)){
                    try{using(File.Open(Exe,FileMode.Open,FileAccess.ReadWrite,FileShare.None)){}}
                    catch(IOException){throw new IOException("Файл Polymir.exe занят. Закройте браузер и повторите установку.");}
                }
                Deploy(Dest,report);
                installedHere=true;
                using(var transfer=Process.Start(new ProcessStartInfo(Exe,"--migrate-profile"){
                    WorkingDirectory=Dest,UseShellExecute=false,CreateNoWindow=true
                })){
                    transfer.WaitForExit();
                    if(transfer.ExitCode!=0)throw new IOException("Не удалось перенести старый профиль. Исходные данные сохранены. Повторите установку после закрытия браузера.");
                }
                Shortcut(Link);
                if(createDesktop)Shortcut(Desktop);
                report(96);
                using(var key=Registry.CurrentUser.CreateSubKey(Reg)){
                    key.SetValue("DisplayName",Title);
                    key.SetValue("DisplayVersion",Version);
                    key.SetValue("DisplayIcon",Exe);
                    key.SetValue("InstallLocation",Dest);
                    key.SetValue("UninstallString","\""+Path.Combine(Dest,"Uninstall.exe")+"\"");
                    key.SetValue("NoModify",1);
                    key.SetValue("NoRepair",1);
                }
                report(100);
            } finally {mutex.ReleaseMutex();}
        }
    }

    readonly Grid view;
    readonly Button primary,secondary,dismiss;
    readonly CheckBox desktopLink;
    bool busy,done;
    T Find<T>(string name) where T:FrameworkElement {return (T)view.FindName(name);}
    static Stream Resource(string name){return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);}
    Setup(){
        using(var stream=Resource("Layout"))view=(Grid)XamlReader.Load(stream);
        using(var stream=Resource("Landscape")){
            var photo=BitmapFrame.Create(stream,BitmapCreateOptions.None,BitmapCacheOption.OnLoad);
            Find<Border>("Landscape").Background=new ImageBrush(photo){Stretch=Stretch.UniformToFill,AlignmentX=AlignmentX.Right};
        }
        primary=Find<Button>("Primary");secondary=Find<Button>("Secondary");dismiss=Find<Button>("Dismiss");
        desktopLink=Find<CheckBox>("DesktopLink");
        Find<TextBlock>("VersionLine").Text="POLYMIR ECLIPSE    /    "+Version+"    ·    Windows x64";
        ShowFolder();
        Find<Button>("Browse").Click+=Browse;
        bool repair=Previous!=null;
        bool update=repair && (string)Registry.GetValue(@"HKEY_CURRENT_USER\"+Reg,"DisplayVersion","")!=Version;
        if(repair)desktopLink.IsChecked=File.Exists(Desktop);
        State(update?"Обновление Polymir":repair?"Восстановить Polymir":"Установка Polymir",
              repair?"Файлы браузера будут обновлены. Закладки, пароли и настройки сохранятся.":"Браузер будет установлен для вашей учётной записи Windows. Права администратора не нужны.",
              update?"Обновить":repair?"Восстановить":"Установить","Отмена",true);
    }
    void State(string title,string intro,string action,string cancel,bool options){
        Find<TextBlock>("Headline").Text=title;
        Find<TextBlock>("Intro").Text=intro;
        Find<StackPanel>("Options").Visibility=options?Visibility.Visible:Visibility.Collapsed;
        Find<StackPanel>("Meter").Visibility=busy||done?Visibility.Visible:Visibility.Collapsed;
        Find<TextBlock>("Details").Visibility=Visibility.Collapsed;
        primary.Content=action;
        primary.Visibility=busy?Visibility.Hidden:Visibility.Visible;
        secondary.Content=cancel;
        secondary.Visibility=dismiss.Visibility=busy?Visibility.Hidden:Visibility.Visible;
    }
    void Progress(int n){
        Find<Border>("Bar").Width=410*n/100.0;
        Find<TextBlock>("Percent").Text=n+" %";
        Find<TextBlock>("Stage").Text=n<70?"Распаковка файлов":n<90?"Обновление браузера":n<96?"Перенос данных":n<100?"Настройка Windows":"Установка завершена";
    }
    void Start(){
        busy=true;
        State("Устанавливаем Polymir","Дождитесь завершения установки.","","",false);
        Progress(0);
    }
    void Finish(){
        busy=false;done=true;
        State("Всё готово","Polymir Eclipse установлен. Открыть браузер сейчас?","Запустить Polymir","Закрыть",false);
        Progress(100);
    }
    void Failure(Exception error){
        busy=false;
        State(done?"Не удалось запустить":"Установка прервана",
            "Закройте открытые окна Polymir и проверьте доступ к папке установки.","Повторить","Закрыть",false);
        var details=Find<TextBlock>("Details");
        details.Visibility=Visibility.Visible;
        details.Text=error is InvalidDataException?"Архив повреждён. Загрузите установщик заново.":error.Message;
        details.ToolTip=details.Text;
        if(!done && !installedHere){
            secondary.Content="Изменить папку";
            secondary.ToolTip="Выбрать другой каталог установки";
        }
    }

    static int RunWizard(){
        var app=new Application();
        var wizard=new Setup();
        var area=SystemParameters.WorkArea;
        double scale=Math.Min(1,Math.Min((area.Width-16)/816,(area.Height-16)/484));
        var window=new Window{Title="Установка Polymir Eclipse",Width=816*scale,Height=484*scale,
            WindowStartupLocation=WindowStartupLocation.CenterScreen,WindowStyle=WindowStyle.None,
            Background=Brushes.Transparent,AllowsTransparency=true,ResizeMode=ResizeMode.NoResize,
            Content=new Viewbox{Child=wizard.view},UseLayoutRounding=true};
        window.MouseLeftButtonDown+=(s,e)=>{if(!e.Handled && e.LeftButton==MouseButtonState.Pressed)window.DragMove();};
        window.Closing+=(s,e)=>e.Cancel=wizard.busy;
        window.KeyDown+=(s,e)=>{if(e.Key==Key.Escape)window.Close();};
        wizard.Find<Button>("Minimize").Click+=(s,e)=>window.WindowState=WindowState.Minimized;
        wizard.secondary.Click+=(s,e)=>{
            if((string)wizard.secondary.Content=="Изменить папку"){
                wizard.Browse(s,e);
                wizard.State("Установка Polymir","Проверьте папку установки и повторите попытку.","Установить","Отмена",true);
                wizard.secondary.ToolTip=null;
            }else window.Close();
        };
        wizard.dismiss.Click+=(s,e)=>window.Close();
        wizard.primary.Click+=async (s,e)=>{
            if(wizard.busy)return;
            try {
                if(wizard.done){
                    Process.Start(new ProcessStartInfo(Exe){WorkingDirectory=Dest});
                    window.Close();return;
                }
                bool shortcut=wizard.desktopLink.IsChecked==true;
                wizard.Start();
                await Task.Run(()=>InstallFiles(shortcut,n=>window.Dispatcher.Invoke(()=>wizard.Progress(n))));
                wizard.Finish();
            } catch(Exception error){wizard.Failure(error);}
        };
        return app.Run(window);
    }

    // Isolated setup smoke test. No shortcuts or registry entries are created.
    static int Verify(string target){
        try {
            if(Destination(Path.Combine(target,"Новая папка"))!=Path.Combine(target,"Новая папка"))throw new IOException("Folder selection failed");
            if(Destination(target)!=target)throw new IOException("Unexpected installation folder");
            Deploy(target,n=>{});
            if(Destination(target)!=Path.Combine(target,"Polymir Eclipse"))throw new IOException("Expected a dedicated subfolder");
            File.Delete(Path.Combine(target,RequiredFile));
            Deploy(target,n=>{});
            CheckFiles(target);
            bool blocked=false;
            using(File.Open(Path.Combine(target,"Uninstall.exe"),FileMode.Open,FileAccess.Read,FileShare.None)){
                try{Deploy(target,n=>{});}catch(IOException){blocked=true;}
            }
            if(!blocked)throw new IOException("Locked file unexpectedly replaced");
            CheckFiles(target);
            var wizard=new Setup();
            wizard.Render(target,"setup",1);
            wizard.Render(target,"scale150",1.5);
            wizard.Start();wizard.Progress(53);wizard.Render(target,"progress",1);
            wizard.Finish();wizard.Render(target,"complete",1);
            return 0;
        }catch(Exception e){
            File.WriteAllText(target+".error.txt",e.ToString());
            return 3;
        }
    }
    void Render(string target,string name,double scale){
        var size=new Size(view.Width,view.Height);
        view.Measure(size);view.Arrange(new Rect(size));view.UpdateLayout();
        var bitmap=new RenderTargetBitmap((int)(size.Width*scale),(int)(size.Height*scale),96*scale,96*scale,PixelFormats.Pbgra32);
        bitmap.Render(view);
        var png=new PngBitmapEncoder();png.Frames.Add(BitmapFrame.Create(bitmap));
        using(var file=File.Open(target+"-"+name+".png",FileMode.CreateNew,FileAccess.Write))png.Save(file);
    }
}
