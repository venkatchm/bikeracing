import numpy as np,pickle,sys
D=pickle.load(open('bike1.pkl','rb')); C=D['C']; S,O,RA,FA=D['S'],D['O'],D['RA'],D['FA']; g={}
def cls(c):
    p=c['P'].reshape(-1,3); lo,hi=p.min(0),p.max(0); m=(lo+hi)/2; o=c['ob']; n=len(c['P'])
    rr=np.hypot(p[:,1]-RA[1],p[:,2]-RA[2]); rf=np.hypot(p[:,1]-FA[1],p[:,2]-FA[2]); dr=np.hypot(m[1]-RA[1],m[2]-RA[2]); df=np.hypot(m[1]-FA[1],m[2]-FA[2])
    if o in (9,21) and lo[1]<.222 and n in (1108,2412): return 'drop'
    if o==9 and lo[1]<.2 and abs(m[2])<.2 and n<900 and hi[1]<.25: return 'drop'
    if c['mat']=='10SG': return 'rw'
    if c['mat']=='9SG': return 'fw'
    if c['mat']=='12SG':
        if rf.max()<.17 and (df<.012 or rf.max()<.115): return 'fw'
        t=(m-O)@S; return 'lower' if hi[1]<.5 or (m[1]<.45) else 'fork'
    if c['mat']=='11SG':
        if rr.max()<.15 and (dr<.012 or rr.max()<.1): return 'rw'
        if m[2]<-.36 and m[1]<.75: return 'swing'
        return 'chassis'
    return 'chassis'
for c in C: c['g']=cls(c); g.setdefault(c['g'],[0,0]); g[c['g']][0]+=1; g[c['g']][1]+=len(c['P'])
print(g); pickle.dump(D,open('bike2.pkl','wb'))
