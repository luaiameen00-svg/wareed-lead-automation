import json,re,sys,subprocess,datetime as dt
# window in UTC ISO prefix compare; args: start end (UTC "2026-12-08T11:00:00")
S,E=sys.argv[1],sys.argv[2]
def r(t): return (dt.datetime.fromisoformat(t[:19])+dt.timedelta(hours=3)).strftime('%I:%M').lstrip('0')
print('== MONITOR')
for l in open('watch.log'):
    t=l[:19]
    if not (S<=t<E): continue
    m=re.match(r'\S+ CLAIM \{"id":(\d+),"name":"([^"]*)".*"page":"([^"]*)".*"res":(\d+)',l)
    if m: print(r(t),'CLAIM' if m.group(4)=='200' else 'LOST',m.group(2),'|',m.group(3)); continue
    m=re.match(r'\S+ SKIP (\d+) (.*) seq',l)
    if m and 'prime' not in l: print(r(t),'SKIP',m.group(2))
print('== FU')
for l in open('fu.log'):
    t=l[:19]
    if S<=t<E and re.search(r' (sent|skip:\S+) ',l): print(r(t),l[25:].strip()[:90])
print('== STATUS CHANGES')
out=subprocess.run(['node','changed.js',S],capture_output=True,text=True).stdout.splitlines()
for x in out[1:]:
    hm=x[:5]
    if hm<E[11:16]: print(r(S[:11]+hm+':00'),x[6:])
