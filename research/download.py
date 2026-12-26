import csv,json,urllib.request,urllib.parse,time,os
from concurrent.futures import ThreadPoolExecutor
S=[r['Symbol'] for r in csv.DictReader(open('data/list.csv'))]+['^NSEI']
def get(s):
    p=f'data/{s}.json'
    if os.path.exists(p): return 1
    n=s if s.startswith('^') else s+'.NS'
    for k in range(3):
        try:
            u=f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(n)}?range=10y&interval=1d'
            d=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read()
            open(p,'wb').write(d); return 1
        except Exception as e: time.sleep(2*(k+1))
    return 0
with ThreadPoolExecutor(6) as ex: r=list(ex.map(get,S))
print(sum(r),len(r))
