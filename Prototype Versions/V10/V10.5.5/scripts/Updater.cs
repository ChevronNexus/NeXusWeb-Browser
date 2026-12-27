using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;

namespace NeXusWeb.Updater
{
    public class Program
    {
        public static int Main(string[] args)
        {
            string sourcePath = null;
            string targetDir = null;
            int parentPid = 0;
            string launchExe = null;

            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (a.Equals("--source", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    sourcePath = args[++i];
                }
                else if (a.Equals("--target", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    targetDir = args[++i];
                }
                else if (a.Equals("--pid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int.TryParse(args[++i], out parentPid);
                }
                else if (a.Equals("--launch", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    launchExe = args[++i];
                }
            }

            if (string.IsNullOrEmpty(targetDir))
            {
                targetDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            }

            if (string.IsNullOrEmpty(launchExe))
            {
                launchExe = Path.Combine(targetDir, "NeXusWeb-V10.5.5.exe");
            }

            // 1. Wait for old browser process to exit
            if (parentPid > 0)
            {
                try
                {
                    var p = Process.GetProcessById(parentPid);
                    if (p != null && !p.HasExited)
                    {
                        if (!p.WaitForExit(7000))
                        {
                            p.Kill();
                        }
                    }
                }
                catch { }
            }

            Thread.Sleep(500);

            // 2. Perform Extraction / Binary Replacement if sourcePath provided
            if (!string.IsNullOrEmpty(sourcePath) && File.Exists(sourcePath))
            {
                try
                {
                    if (sourcePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                    {
                        // Launch standalone setup in silent update mode
                        var psi = new ProcessStartInfo
                        {
                            FileName = sourcePath,
                            Arguments = "/SILENT /UPDATE",
                            UseShellExecute = false,
                            CreateNoWindow = true
                        };
                        var proc = Process.Start(psi);
                        if (proc != null)
                        {
                            proc.WaitForExit();
                        }
                    }
                    else if (sourcePath.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
                    {
                        // Unpack zip directly into targetDir
                        ExtractZip(sourcePath, targetDir);
                    }
                }
                catch (Exception ex)
                {
                    File.WriteAllText(Path.Combine(Path.GetTempPath(), "nexus_update_error.log"), ex.ToString());
                }
            }

            // 3. Clean up source file
            if (!string.IsNullOrEmpty(sourcePath))
            {
                try { File.Delete(sourcePath); } catch { }
            }

            // 4. Launch the updated application
            if (File.Exists(launchExe))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = launchExe,
                        Arguments = "--updated",
                        UseShellExecute = true
                    });
                }
                catch { }
            }

            return 0;
        }

        private static void ExtractZip(string zipPath, string extractPath)
        {
            string fullRoot = Path.GetFullPath(extractPath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
            using (var archive = ZipFile.OpenRead(zipPath))
            {
                foreach (var entry in archive.Entries)
                {
                    string fullDestPath = Path.GetFullPath(Path.Combine(extractPath, entry.FullName));
                    if (!fullDestPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    string destDir = Path.GetDirectoryName(fullDestPath);

                    if (!Directory.Exists(destDir) && !string.IsNullOrEmpty(destDir))
                    {
                        Directory.CreateDirectory(destDir);
                    }

                    if (!string.IsNullOrEmpty(entry.Name))
                    {
                        for (int attempt = 0; attempt < 5; attempt++)
                        {
                            try
                            {
                                entry.ExtractToFile(fullDestPath, true);
                                break;
                            }
                            catch (IOException)
                            {
                                Thread.Sleep(300);
                            }
                        }
                    }
                }
            }
        }
    }
}

