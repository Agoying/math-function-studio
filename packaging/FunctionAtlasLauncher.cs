// 函数实验室 · Function Atlas — 便携启动器
// 把网页资源内嵌进单个 EXE，首次运行释放到 %LOCALAPPDATA%\FunctionAtlas\web-<版本>，
// 然后以 Edge/Chrome 的 --app 模式打开（无地址栏的独立窗口）；找不到 Chromium 浏览器时回退到默认浏览器。
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

namespace FunctionAtlas
{
    internal static class Program
    {
        private const string Version = "1.0.0";
        private static readonly string[] WebFiles = { "index.html", "styles.css", "js/core.js", "js/plot.js", "js/app.js" };

        [STAThread]
        private static int Main(string[] args)
        {
            bool extractOnly = Array.IndexOf(args, "--extract-only") >= 0;
            try
            {
                // FA_DATA_ROOT 仅用于自动化测试/便携场景；普通运行优先使用 LocalAppData。
                string root = Environment.GetEnvironmentVariable("FA_DATA_ROOT");
                if (string.IsNullOrEmpty(root))
                {
                    root = ResolveDataRoot();
                }
                string webRoot = Path.Combine(root, "web-" + Version);
                Directory.CreateDirectory(Path.Combine(webRoot, "js"));
                Assembly assembly = Assembly.GetExecutingAssembly();
                foreach (string relative in WebFiles)
                {
                    string resource = "FunctionAtlas.Web." + relative.Replace("/", ".").Replace("\\", ".");
                    using (Stream stream = assembly.GetManifestResourceStream(resource))
                    {
                        if (stream == null) throw new InvalidOperationException("缺少内嵌资源：" + resource);
                        using (MemoryStream buffer = new MemoryStream())
                        {
                            stream.CopyTo(buffer);
                            WriteIfChanged(Path.Combine(webRoot, relative.Replace('/', Path.DirectorySeparatorChar)), buffer.ToArray());
                        }
                    }
                }

                string index = Path.Combine(webRoot, "index.html");
                if (extractOnly) return 0;

                string browser = FindChromiumBrowser();
                if (browser != null)
                {
                    ProcessStartInfo start = new ProcessStartInfo();
                    start.FileName = browser;
                    start.Arguments = "--app=\"" + new Uri(index).AbsoluteUri + "\" --window-size=1480,940";
                    start.UseShellExecute = true;
                    Process.Start(start);
                }
                else
                {
                    Process.Start(new ProcessStartInfo(index) { UseShellExecute = true });
                }
                return 0;
            }
            catch (Exception ex)
            {
                if (extractOnly)
                {
                    try
                    {
                        string errorLog = Environment.GetEnvironmentVariable("FA_ERROR_LOG");
                        if (string.IsNullOrEmpty(errorLog)) errorLog = Path.Combine(Path.GetTempPath(), "FunctionAtlas-extract-error.log");
                        File.WriteAllText(errorLog, ex.ToString());
                    }
                    catch { /* 诊断日志写入失败不覆盖原始错误 */ }
                }
                else
                {
                    MessageBox.Show("函数实验室启动失败：\n\n" + ex.Message, "函数实验室 · Function Atlas",
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }

        // 某些受限账户/受控文件夹环境下 LocalAppData 不可写；此时自动回退到当前用户的临时目录，
        // 避免启动器在解包阶段直接失败（正常账户仍然使用 LocalAppData，不改变安装数据位置）。
        private static string ResolveDataRoot()
        {
            string localRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "FunctionAtlas");
            if (CanUseDataRoot(localRoot)) return localRoot;
            // 便携场景：EXE 所在目录可写时，把解包数据放在 EXE 旁的 data 文件夹，整个程序可随 U 盘带走。
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            if (!string.IsNullOrEmpty(exeDir))
            {
                string portableRoot = Path.Combine(exeDir, "data", "FunctionAtlas");
                if (CanUseDataRoot(portableRoot)) return portableRoot;
            }
            string tempRoot = Path.Combine(Path.GetTempPath(), "FunctionAtlas");
            if (CanUseDataRoot(tempRoot)) return tempRoot;
            throw new UnauthorizedAccessException("没有可写入的数据目录（LocalAppData、程序旁的 data 文件夹与 Temp 均不可写）。");
        }

        private static bool CanUseDataRoot(string root)
        {
            try
            {
                string probeDir = Path.Combine(root, "web-" + Version, "js");
                Directory.CreateDirectory(probeDir);
                string probe = Path.Combine(root, ".write-test-" + Guid.NewGuid().ToString("N") + ".tmp");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return true;
            }
            catch (UnauthorizedAccessException) { return false; }
            catch (IOException) { return false; }
            catch (NotSupportedException) { return false; }
        }

        private static void WriteIfChanged(string path, byte[] data)
        {
            if (File.Exists(path))
            {
                try
                {
                    byte[] old = File.ReadAllBytes(path);
                    if (BytesEqual(old, data)) return;
                }
                catch (IOException) { /* 旧文件暂时被占用时继续尝试覆盖 */ }
            }
            File.WriteAllBytes(path, data);
        }

        private static bool BytesEqual(byte[] a, byte[] b)
        {
            if (a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) return false;
            return true;
        }

        private static string FindChromiumBrowser()
        {
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] products =
            {
                @"Microsoft\Edge\Application\msedge.exe",
                @"Microsoft\Edge Beta\Application\msedge.exe",
                @"Microsoft\Edge Dev\Application\msedge.exe",
                @"Google\Chrome\Application\chrome.exe"
            };
            foreach (string product in products)
            {
                foreach (string baseDir in new[] { pf86, pf, local })
                {
                    if (string.IsNullOrEmpty(baseDir)) continue;
                    string candidate = Path.Combine(baseDir, product);
                    if (File.Exists(candidate)) return candidate;
                }
                string exeName = Path.GetFileName(product);
                foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
                {
                    try
                    {
                        using (RegistryKey key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exeName))
                        {
                            if (key == null) continue;
                            string path = key.GetValue(null) as string;
                            if (!string.IsNullOrEmpty(path)) path = path.Trim('"');
                            if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
                        }
                    }
                    catch { /* 注册表不可读时忽略该候选 */ }
                }
            }
            return null;
        }
    }
}
