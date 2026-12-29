import json,glob,datetime as dt,numpy as np,collections,pickle
def load(p):
    r=json.load(open(p))['chart']['result'][0]; q=r['indicators']['quote'][0]; B=[]
    for t,o,h,l,c,v in zip(r['timestamp'],q['open'],q['high'],q['low'],q['close'],q['volume']):
        if None in (o,h,l,c) or not v or c<=0 or o<=0: continue
        B.append(((dt.datetime(1970,1,1)+dt.timedelta(seconds=t+19800)).date(),o,h,l,c,v))
    # The files hold the full history. Every record but the weekly Elliott count uses the last ten years.
    if not B: return B
    end=B[-1][0]; start=(end.year-10,end.month,end.day)
    return [b for b in B if (b[0].year,b[0].month,b[0].day)>=start]
def sma(a,n):
    s=np.full(len(a),np.nan); c=np.cumsum(np.insert(a,0,0)); s[n-1:]=(c[n:]-c[:-n])/n; return s
def rsi(c,n=14):
    d=np.diff(c,prepend=c[0]); u=np.maximum(d,0); w=np.maximum(-d,0); au=ad=0; out=np.full(len(c),np.nan)
    for i in range(1,len(c)):
        if i<=n: au+=u[i]/n; ad+=w[i]/n
        else: au=(au*(n-1)+u[i])/n; ad=(ad*(n-1)+w[i])/n
        if i>=n: out[i]=100-100/(1+au/ad) if ad else 100
    return out
def pivots(H,L,thr):
    # zigzag pivots with the bar on which each becomes known
    P=[]; d=1; ei=0
    for i in range(1,len(H)):
        if d==1:
            if H[i]>H[ei]: ei=i
            elif L[i]<H[ei]*(1-thr): P.append(('H',ei,H[ei],i)); d=-1; ei=i
        else:
            if L[i]<L[ei]: ei=i
            elif H[i]>L[ei]*(1+thr): P.append(('L',ei,L[ei],i)); d=1; ei=i
    return P
def signals(O,H,L,C,V):
    n=len(C); S=collections.defaultdict(list)  # name -> (i, stop)
    r=rsi(C); s20,s50,s200=sma(C,20),sma(C,50),sma(C,200)
    tr=np.maximum(H-L,np.maximum(abs(H-np.roll(C,1)),abs(L-np.roll(C,1)))); atr=sma(tr,14); v20=sma(V,20)
    # DeMark. A new buy setup restarts a running countdown only at 22 bars, or if its true range is
    # 100-200% of the buy setup before it. Same rule as lib/engine/demark.ts.
    bs=ss=0; cd=None; before=None; hi=lo=low=0
    for i in range(4,n):
        down=C[i]<C[i-4]
        if not down and bs>=9: before=hi-lo
        bs=bs+1 if down else 0; ss=ss+1 if C[i]>C[i-4] else 0
        if bs:
            th,tl=max(H[i],C[i-1]),min(L[i],C[i-1])
            hi,lo,low=(th,tl,L[i]) if bs==1 else (max(hi,th),min(lo,tl),min(low,L[i]))
            if bs==9: S['DeMark buy 9'].append((i,low)); tdst=hi
            if bs>=9:
                start=i-bs
                if cd: go=(cd['run']!=start and before is not None and before<=hi-lo<=2*before) or bs==22
                else: go=bs==9
                if go: cd={'n':0,'c8':None,'t':tdst,'lo':low,'run':start}
        if ss==9:
            S['DeMark sell 9 (bearish)'].append((i,None)); cd=None
        if cd:
            cd['lo']=min(cd['lo'],L[i])
            if min(L[i],C[i-1])>cd['t']: cd=None
            elif C[i]<=L[i-2]:
                if cd['n']==12:
                    if L[i]<=cd['c8']: S['DeMark buy 13'].append((i,cd['lo'])); cd=None
                else:
                    cd['n']+=1
                    if cd['n']==8: cd['c8']=C[i]
    last=collections.defaultdict(lambda:-99)
    def add(k,i,stop,gap=20):
        if i-last[k]>=gap: S[k].append((i,stop)); last[k]=i
    for i in range(210,n):
        if r[i-1]<30<=r[i]: add('RSI recovers above 30',i,L[i-10:i+1].min(),10)
        if s50[i-1]<=s200[i-1] and s50[i]>s200[i]: add('Golden cross 50/200',i,L[i-30:i+1].min())
        if s50[i-1]>=s200[i-1] and s50[i]<s200[i]: add('Death cross (bearish)',i,None)
        rg=H[i]-L[i]; body=abs(C[i]-O[i]); lo=min(O[i],C[i])-L[i]; up=H[i]-max(O[i],C[i])
        if rg>0 and rg>=.8*atr[i]:
            if lo>=2*body and up<=.15*rg and body<=.35*rg and C[i-1]<C[i-8]*.95 and L[i]<=L[i-10:i+1].min(): add('Hammer',i,L[i],5)
            if up>=2*body and lo<=.15*rg and body<=.35*rg and C[i-1]>C[i-8]*1.05 and H[i]>=H[i-10:i+1].max(): add('Shooting star (bearish)',i,None,5)
        vol=V[i]>1.5*v20[i-1]
        # ascending triangle: flat top, rising lows
        W=40; top=H[i-W:i].max()
        hits=np.where(H[i-W:i]>=top*.98)[0]
        if C[i]>top and C[i-1]<=top and vol and len(hits)>=3 and hits[-1]-hits[0]>=10:
            a,b,c_=L[i-40:i-27].min(),L[i-27:i-14].min(),L[i-14:i].min()
            if a<b*.985 and b<c_*.985 and (top-a)/top<.25: add('Ascending triangle breakout',i,c_)
        # pole and flag / pennant
        for F in (8,12,15):
            pole=C[i-F]/C[i-F-15]-1 if i-F-15>=0 else 0
            fh=H[i-F:i].max(); fl=L[i-F:i].min(); ph=H[i-F-15:i-F+1].max()
            if pole>.20 and fh<=ph*1.03 and fl>ph*.88 and C[i]>fh and C[i-1]<=fh and vol:
                add('Flag / pennant breakout',i,fl); break
        # cup and handle
        for W in (60,90,130):
            if i-W<0: continue
            hh=H[i-W:i-10]; k=int(np.argmax(hh[:len(hh)//3])); left=hh[k]; a=i-W+k
            if i-a<40: continue
            seg=L[a:i-10]; j=int(np.argmin(seg)); bot=seg[j]; depth=1-bot/left
            if not(.12<=depth<=.35 and .25<=j/len(seg)<=.75): continue
            rim=H[a+j:i-5].max() if i-5>a+j else 0
            hl=L[i-10:i].min()
            if not(rim>=left*.95 and rim<=left*1.05 and 0.03<=1-hl/rim<=.12): continue
            if (L[a:i-10]<bot+(left-bot)*.33).sum()<len(seg)*.15: continue
            if C[i]>rim and C[i-1]<=rim and vol: add('Cup and handle breakout',i,hl); break
        if C[i]>H[i-250 if i>=250 else 0:i].max() and vol: add('52-week high breakout on volume',i,L[i-10:i+1].min(),40)
    # Elliott wave-3 trigger from confirmed pivots only
    P=pivots(H,L,.12); done=set()
    for a in range(len(P)-2):
        p0,p1,p2=P[a:a+3]
        if p0[0]!='L': continue
        ret=(p1[2]-p2[2])/(p1[2]-p0[2])
        if not(p2[2]>p0[2] and .382<=ret<=.786): continue
        end=P[a+3][3] if a+3<len(P) else n
        for i in range(p2[3],min(n,p2[1]+90)):
            if i>=210 and C[i]>p1[2] and C[i-1]<=p1[2]:
                S['Elliott wave 3 entry'].append((i,p2[2])); break
            if L[i]<p2[2]: break
    return S
def simulate(O,H,L,C,i,stop):
    e=O[i+1]
    if stop is None: return None
    stop=stop*.995
    stop=min(max(stop,e*.75),e*.97)
    tgt=e+2*(e-stop)
    for j in range(i+1,min(len(C),i+61)):
        if L[j]<=stop: x=min(O[j],stop) if j>i+1 else stop; break
        if H[j]>=tgt: x=max(O[j],tgt) if j>i+1 else tgt; break
    else:
        x=C[j]
    return (x/e-1)-.003, ((x/e-1)-.003)/((e-stop)/e)
# All NSE and BSE companies above this market cap in Rs crore, as in research/common.ts.
import pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent; MIN_CAP=500
keep={c[0] for c in json.loads((ROOT/'lib'/'universe.json').read_text())['companies'] if c[2]>=MIN_CAP}
data={}
for f in sorted(glob.glob('data/*.json')):
    s=f[5:-5]
    if s not in keep: continue
    try: B=load(f)
    except Exception: continue
    if len(B)>300: data[s]=B
# equal-weight universe forward returns by entry date
base={20:collections.defaultdict(list),60:collections.defaultdict(list)}
arr={}
for s,B in data.items():
    D=[b[0] for b in B]; O,H,L,C,V=[np.array([b[k] for b in B],float) for k in range(1,6)]
    bad=np.abs(np.diff(C,prepend=C[0])/np.roll(C,1))>.35; bad[0]=False
    arr[s]=(D,O,H,L,C,V,np.cumsum(bad))
    for h in (20,60):
        for i in range(210,len(C)-h-1):
            if arr[s][6][i+h]-arr[s][6][max(i-30,0)]==0:
                base[h][D[i]].append(C[i+h]/O[i+1]-1)
base={h:{d:(np.mean(v),np.median(v),np.mean(np.array(v)>0)) for d,v in m.items()} for h,m in base.items()}
res=collections.defaultdict(list)
rng=np.random.default_rng(7)
for s,(D,O,H,L,C,V,bad) in arr.items():
    S=signals(O,H,L,C,V)
    if len(C)>300: S['RANDOM DAY (benchmark)']=[(int(i),L[i-10:i+1].min()) for i in rng.integers(210,len(C)-62,12)]
    for k,lst in S.items():
        for i,stop in lst:
            if i<210 or i+61>=len(C): continue
            if bad[i+60]-bad[max(i-30,0)]: continue
            e=O[i+1]; row=dict(s=s,d=D[i])
            for h in (20,60):
                r=C[i+h]/e-1; row[f'r{h}']=r-.003; row[f'x{h}']=r-base[h][D[i]][0] if D[i] in base[h] else np.nan
            row['sim']=simulate(O,H,L,C,i,stop)
            res[k].append(row)
pickle.dump((res,base),open('res.pkl','wb'))
print('stocks',len(arr),'from',min(a[0][210] for a in arr.values()))
def rep(rows):
    n=len(rows)
    if not n: return 'none'
    r20=np.array([x['r20'] for x in rows]); r60=np.array([x['r60'] for x in rows])
    x20=np.nanmean([x['x20'] for x in rows]); x60=np.nanmean([x['x60'] for x in rows])
    # month-clustered t-stat of excess 60d
    m=collections.defaultdict(list)
    for x in rows:
        if not np.isnan(x['x60']): m[(x['d'].year,x['d'].month)].append(x['x60'])
    mm=np.array([np.mean(v) for v in m.values()]); t=mm.mean()/(mm.std(ddof=1)/len(mm)**.5)
    out=f"n={n} win20={np.mean(r20>0):.0%} avg20={r20.mean():+.1%} ex20={x20:+.1%} | win60={np.mean(r60>0):.0%} avg60={r60.mean():+.1%} med60={np.median(r60):+.1%} ex60={x60:+.1%} t={t:.1f}"
    sim=[x['sim'] for x in rows if x['sim']]
    if sim:
        R=np.array([a[1] for a in sim]); P=np.array([a[0] for a in sim])
        out+=f" || stop/target win={np.mean(P>0):.0%} avgR={R.mean():+.2f} avg={P.mean():+.1%}"
    return out
for k,v in sorted(res.items()):
    print('\n'+k); print(' ALL ',rep(v)); print(' 17-21',rep([x for x in v if x['d'].year<=2021])); print(' 22-26',rep([x for x in v if x['d'].year>=2022]))
for h in (20,60):
    v=np.array([base[h][d] for d in base[h]]); print('base',h,'avg',v[:,0].mean(),'win',v[:,2].mean())
# Write the signal tables shown on the dashboard. The other sections of record.json come from the .ts scripts.
path=ROOT/'lib'/'record.json'
if path.exists():
    rec=json.loads(path.read_text())
    ex=lambda v:round(float(np.nanmean([x['x60'] for x in v]))*100,1)
    buy,warn={},{}
    for k,v in res.items():
        if '(bearish)' in k: warn[k.replace(' (bearish)','')]=dict(n=len(v),excess60=ex(v)); continue
        P,R=np.array([x['sim'] for x in v]).T
        buy['Random day (benchmark)' if k.startswith('RANDOM') else k]=dict(n=len(v),win=round(float((P>0).mean())*100),avg=round(float(P.mean())*100,1),r=round(float(R.mean()),2),excess60=ex(v))
    rec['universe']=f'{len(arr):,} NSE and BSE stocks worth over ₹{MIN_CAP} crore today, signals from late 2017'
    rec['buy']=dict(sorted(buy.items(),key=lambda x:-x[1]['r'])); rec['warn']=dict(sorted(warn.items()))
    path.write_text(json.dumps(rec,indent=1,ensure_ascii=False)+'\n')
