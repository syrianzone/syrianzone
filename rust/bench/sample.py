"""Sample CPU and memory of the app under test (a container) and of the load generator (a pid) once per second.

usage: sample.py --container NAME --out samples.csv [--gen-pid PID]

Runs until SIGTERM. Container numbers come from its cgroup (v2), found through /proc/<init pid>/cgroup, so every process in
the container counts: nginx, every PHP-FPM child, the queue worker and the idle services for PHP; the one binary for Rust.
  app_cpu_pct   cgroup cpu.stat usage over the interval, in percent of one core (200 = both pinned cores busy)
  app_mem_bytes cgroup memory.current minus inactive_file, the working set docker stats reports
  app_rss_bytes sum of VmRSS over the cgroup's processes; counts shared pages once per process, so it overstates FPM
The generator columns say whether k6 itself was the bottleneck.
"""
import argparse
import os
import signal
import subprocess
import sys
import time

TICK = os.sysconf('SC_CLK_TCK')
stop = False


def on_term(*_):
  global stop
  stop = True


def read(path):
  with open(path) as f:
    return f.read()


def cgroup_dir(container):
  pid = subprocess.check_output(['docker', 'inspect', '-f', '{{.State.Pid}}', container], text=True).strip()
  for line in read(f'/proc/{pid}/cgroup').splitlines():
    if line.startswith('0::'):
      d = '/sys/fs/cgroup' + line[3:]
      if os.path.exists(d + '/cpu.stat'):
        return d
  raise SystemExit(f'no cgroup v2 directory for container {container} (pid {pid}); this sampler needs cgroup v2')


def cgroup_cpu_usec(d):
  for line in read(d + '/cpu.stat').splitlines():
    if line.startswith('usage_usec '):
      return int(line.split()[1])
  return 0


def cgroup_mem(d):
  current = int(read(d + '/memory.current'))
  stat = dict(line.split() for line in read(d + '/memory.stat').splitlines())
  return current - int(stat.get('inactive_file', 0))


def rss(pid):
  try:
    for line in read(f'/proc/{pid}/status').splitlines():
      if line.startswith('VmRSS:'):
        return int(line.split()[1]) * 1024
  except OSError:
    pass
  return 0


def pid_cpu_sec(pid):
  try:
    fields = read(f'/proc/{pid}/stat').rsplit(')', 1)[1].split()
    return (int(fields[11]) + int(fields[12])) / TICK
  except (OSError, IndexError):
    return None


def main():
  ap = argparse.ArgumentParser()
  ap.add_argument('--container', required=True)
  ap.add_argument('--out', required=True)
  ap.add_argument('--gen-pid', type=int)
  ap.add_argument('--interval', type=float, default=1.0)
  a = ap.parse_args()
  signal.signal(signal.SIGTERM, on_term)
  signal.signal(signal.SIGINT, on_term)
  d = cgroup_dir(a.container)
  out = open(a.out, 'w', buffering=1)
  out.write('t,app_cpu_pct,app_mem_bytes,app_rss_bytes,app_procs,gen_cpu_pct,gen_rss_bytes\n')
  last_t, last_cpu, last_gen = time.monotonic(), cgroup_cpu_usec(d), pid_cpu_sec(a.gen_pid) if a.gen_pid else None
  while not stop:
    time.sleep(a.interval)
    try:
      now, cpu = time.monotonic(), cgroup_cpu_usec(d)
      pids = read(d + '/cgroup.procs').split()
      mem = cgroup_mem(d)
    except OSError:
      print('app cgroup is gone; the container stopped', file=sys.stderr)
      break
    dt = now - last_t
    app_cpu = (cpu - last_cpu) / 1e6 / dt * 100
    gen_cpu, gen_rss = '', ''
    if a.gen_pid:
      g = pid_cpu_sec(a.gen_pid)
      if g is not None and last_gen is not None:
        gen_cpu, gen_rss = f'{(g - last_gen) / dt * 100:.1f}', rss(a.gen_pid)
      last_gen = g
    out.write(f'{time.time():.3f},{app_cpu:.1f},{mem},{sum(rss(p) for p in pids)},{len(pids)},{gen_cpu},{gen_rss}\n')
    last_t, last_cpu = now, cpu


if __name__ == '__main__':
  main()
