import json,sys,collections
r=[x for x in json.load(open(sys.argv[1]+'/scores.json')) if 'ssim' in x]
g=collections.defaultdict(list)
for x in r: g[x['name']].append(x)
rows=[]
for k,v in g.items(): rows.append((k,sum(x['ssim'] for x in v)/len(v),sum(x['bytes'] for x in v)/len(v)/1024,sum(x['paths'] for x in v)/len(v),sum(x['ms'] for x in v)/len(v),len(v)))
for k,s,b,p,m,n in sorted(rows,key=lambda t:-t[1]): print(k.ljust(26),f"ssim {s:.4f}  {b:7.1f}KB  {p:6.0f}p  {m:5.0f}ms n={n}")
