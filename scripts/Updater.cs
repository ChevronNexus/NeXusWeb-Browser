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
            bool updateSucceeded = true;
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
                            if (proc.ExitCode != 0)
                            {
                                updateSucceeded = false;
                                File.WriteAllText(
                                    Path.Combine(Path.GetTempPath(), "nexus_update_error.log"),
                                    "Installer exited with code " + proc.ExitCode
                                );
                            }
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
                    updateSucceeded = false;
                    File.WriteAllText(Path.Combine(Path.GetTempPath(), "nexus_update_error.log"), ex.ToString());
                }
            }

            // 3. Clean up source file only when update succeeded
            if (updateSucceeded && !string.IsNullOrEmpty(sourcePath))
            {
                try { File.Delete(sourcePath); } catch { }
            }

            // 4. Launch the updated application (auto-detect renamed exe such as NeXusWeb-V11.exe)
            string exeToLaunch = ResolveUpdatedExecutable(targetDir, launchExe);
            if (!string.IsNullOrEmpty(exeToLaunch) && File.Exists(exeToLaunch))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = exeToLaunch,
                        Arguments = "--updated",
                        UseShellExecute = true
                    });
                }
                catch { }
            }

            return updateSucceeded ? 0 : 1;
        }

        private static string ResolveUpdatedExecutable(string targetDir, string preferredExe)
        {
            // Check newest NeXusWeb*.exe inside targetDir first (handles v10.5.5 -> v11.x rename)
            string found = FindNewestBrowserExe(targetDir);
            if (!string.IsNullOrEmpty(found))
            {
                return found;
            }

            if (!string.IsNullOrEmpty(preferredExe) && File.Exists(preferredExe))
            {
                return preferredExe;
            }

            // Also scan %LOCALAPPDATA%\ChevronNexus\ for a newer major version folder (e.g. NeXusWeb-V11)
            try
            {
                string chevronRoot = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ChevronNexus"
                );
                if (Directory.Exists(chevronRoot))
                {
                    string[] dirs = Directory.GetDirectories(chevronRoot, "NeXusWeb*");
                    DateTime bestTime = DateTime.MinValue;
                    string bestExe = null;
                    foreach (string dir in dirs)
                    {
                        string candidate = FindNewestBrowserExe(dir);
                        if (!string.IsNullOrEmpty(candidate))
                        {
                            DateTime wt = File.GetLastWriteTimeUtc(candidate);
                            if (wt > bestTime)
                            {
                                bestTime = wt;
                                bestExe = candidate;
                            }
                        }
                    }
                    if (!string.IsNullOrEmpty(bestExe)) return bestExe;
                }
            }
            catch { }

            return preferredExe;
        }

        private static string FindNewestBrowserExe(string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return null;
            try
            {
                string[] files = Directory.GetFiles(dir, "NeXusWeb*.exe");
                DateTime bestTime = DateTime.MinValue;
                string best = null;
                foreach (string f in files)
                {
                    string name = Path.GetFileName(f).ToLowerInvariant();
                    if (name.Contains("setup") || name.Contains("uninstall") || name.Contains("updater"))
                    {
                        continue;
                    }
                    DateTime wt = File.GetLastWriteTimeUtc(f);
                    if (wt > bestTime)
                    {
                        bestTime = wt;
                        best = f;
                    }
                }
                return best;
            }
            catch
            {
                return null;
            }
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

