// 函数实验室 · Function Atlas — Windows 安装程序
// 自包含安装：内嵌便携版启动器与卸载脚本，不依赖 IExpress；安装路径含空格时也能正常运行。
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

namespace FunctionAtlas.Setup
{
    internal static class Program
    {
        private const string Version = "1.0.1";
        private const string SetupResourcePrefix = "FunctionAtlas.Setup.";

        [STAThread]
        private static int Main(string[] args)
        {
            bool quiet = IsQuiet(args);
            bool testMode = false;
            string appDir = null;
            try
            {
                string customRoot = Environment.GetEnvironmentVariable("FA_INSTALL_ROOT");
                if (!string.IsNullOrEmpty(customRoot))
                {
                    testMode = true;
                    appDir = customRoot;
                }
                else
                {
                    appDir = Path.Combine(
                        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"),
                        "FunctionAtlas");
                }

                Directory.CreateDirectory(appDir);
                string exe = Path.Combine(appDir, "FunctionAtlas.exe");
                string uninstallScript = Path.Combine(appDir, "uninstall.ps1");
                WriteEmbedded("FunctionAtlas.exe", exe);
                WriteEmbedded("uninstall.ps1", uninstallScript);

                if (!testMode)
                {
                    CreateShortcuts(exe, appDir);
                    RegisterUninstall(appDir, exe, uninstallScript);
                    if (!quiet)
                    {
                        ProcessStartInfo start = new ProcessStartInfo(exe);
                        start.UseShellExecute = true;
                        start.WorkingDirectory = appDir;
                        Process.Start(start);
                    }
                }
                return 0;
            }
            catch (Exception ex)
            {
                try
                {
                    string errorLog = Environment.GetEnvironmentVariable("FA_ERROR_LOG");
                    if (string.IsNullOrEmpty(errorLog)) errorLog = Path.Combine(Path.GetTempPath(), "FunctionAtlas-setup-error.log");
                    File.WriteAllText(errorLog, ex.ToString());
                }
                catch { /* 写入诊断日志失败时保留原始异常 */ }
                if (!quiet)
                {
                    MessageBox.Show("函数实验室安装失败：\n\n" + ex.Message, "函数实验室安装程序",
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }

        private static bool IsQuiet(string[] args)
        {
            if (args == null) return false;
            foreach (string arg in args)
            {
                string value = (arg ?? string.Empty).Trim().ToLowerInvariant();
                if (value == "/q" || value == "/quiet" || value == "/s" || value == "-q" || value == "--quiet") return true;
            }
            return false;
        }

        private static void WriteEmbedded(string resourceName, string targetPath)
        {
            Assembly assembly = Assembly.GetExecutingAssembly();
            string fullName = SetupResourcePrefix + resourceName;
            using (Stream stream = assembly.GetManifestResourceStream(fullName))
            {
                if (stream == null) throw new InvalidOperationException("缺少安装资源：" + fullName);
                using (MemoryStream buffer = new MemoryStream())
                {
                    stream.CopyTo(buffer);
                    byte[] bytes = buffer.ToArray();
                    if (File.Exists(targetPath)) File.SetAttributes(targetPath, FileAttributes.Normal);
                    File.WriteAllBytes(targetPath, bytes);
                }
            }
        }

        private static void CreateShortcuts(string exe, string appDir)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) throw new InvalidOperationException("系统缺少 WScript.Shell，无法创建快捷方式");
            dynamic shell = Activator.CreateInstance(shellType);
            string[] folders = new string[] {
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                Environment.GetFolderPath(Environment.SpecialFolder.Programs)
            };
            foreach (string folder in folders)
            {
                if (string.IsNullOrEmpty(folder)) continue;
                Directory.CreateDirectory(folder);
                string lnkPath = Path.Combine(folder, "Function Atlas.lnk");
                dynamic shortcut = shell.CreateShortcut(lnkPath);
                shortcut.TargetPath = exe;
                shortcut.WorkingDirectory = appDir;
                shortcut.IconLocation = exe + ",0";
                shortcut.Description = "Function Atlas - math function recognition and graphing";
                shortcut.Save();
            }
        }

        private static void RegisterUninstall(string appDir, string exe, string uninstallScript)
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\FunctionAtlas"))
            {
                if (key == null) throw new InvalidOperationException("无法写入卸载登记信息");
                key.SetValue("DisplayName", "Function Atlas", RegistryValueKind.String);
                key.SetValue("DisplayVersion", Version, RegistryValueKind.String);
                key.SetValue("Publisher", "Agoying", RegistryValueKind.String);
                key.SetValue("InstallLocation", appDir, RegistryValueKind.String);
                key.SetValue("DisplayIcon", exe + ",0", RegistryValueKind.String);
                key.SetValue("UninstallString", "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"" + uninstallScript + "\"", RegistryValueKind.String);
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }
    }
}
