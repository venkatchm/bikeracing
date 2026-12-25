import sys; sys.path.insert(0,'../py')
from eng import *
import json,os
h=rd('49326.wav'); k=rd('428191.wav')
def follow(x,t0,t1,f0,back=False):
    n=4096; T=np.arange(t0,t1,.01); T=T[::-1] if back else T; f=f0; o=[]
    for t in T:
        i=int(t*SR)-n//2; s=x[max(0,i):max(0,i)+n]; X=np.abs(np.fft.rfft(s*np.hanning(n),n*8)); X/=X.max()+1e-9; c=np.linspace(f*.97,f*1.03,49); b=n*8/SR
        sc=[np.log1p(30*X[int(round(q*b))])+.8*np.log1p(30*X[int(round(2*q*b))])+.5*np.log1p(30*X[int(round(3*q*b))])+.4*np.log1p(30*X[int(round(.5*q*b))])+.4*np.log1p(30*X[int(round(1.5*q*b))])-abs(q/f-1)*4 for q in c]; f=c[int(np.argmax(sc))]; o.append((t,f))
    o=np.array(o); o=o[::-1] if back else o; o[:,1]=np.convolve(np.pad(o[:,1],4,'edge'),np.ones(9)/9,'valid'); return o
def loop(x,tr,rpm,name,cyc=None,sr=32000,xf=.08):
    f0=rpm/30.; t,f=tr[:,0],tr[:,1]; ph=np.concatenate([[0],np.cumsum((f[1:]+f[:-1])/2*np.diff(t))]); D=ph[-1]/f0; N=int((D-xf)*f0/4)*4; tt=np.arange(int((N/f0+xf)*sr))/sr; ts=np.interp(tt*f0,ph,t); hi=sosfiltfilt(butter(4,min(.98,14500/(SR/2)),output='sos'),x[int(t[0]*SR)-200:int(t[-1]*SR)+2000]); y=np.interp(ts*SR-int(t[0]*SR)+200,np.arange(len(hi)),hi)
    # even out level, then close the loop with an equal-power crossfade
    e=np.sqrt(np.convolve(y**2,np.ones(sr//12)/(sr//12),'same'))+1e-4; y=y/np.interp(np.arange(len(y)),np.linspace(0,len(y),14),[np.median(a) for a in np.array_split(e,14)]); L=int(round(N/f0*sr)); X=len(y)-L; w=np.linspace(0,1,X); z=y[:L].copy(); z[:X]=y[:X]*np.sqrt(w)+y[L:L+X]*np.sqrt(1-w); z=sosfiltfilt(butter(2,28/(sr/2),'high',output='sos'),np.tile(z,3))[L:2*L]; z*=.16/np.sqrt((z**2).mean()); z=np.tanh(z*1.1)/1.1
    w_=wave.open('out/'+name+'.wav','wb'); w_.setnchannels(1); w_.setsampwidth(2); w_.setframerate(sr); w_.writeframes((np.clip(z,-1,1)*32767).astype('<i2').tobytes()); w_.close(); 
    X=np.abs(np.fft.rfft(np.tile(z,2)[:sr]*np.hanning(min(sr,2*L)) if 2*L>=sr else np.tile(z,4)[:sr]*np.hanning(sr))); print(name,'rpm',rpm,'len %.2fs'%(L/sr),'peak %.2f'%abs(z).max(),'strongest Hz',[int(i) for i in np.argsort(-X)[:5]],'expected firing',round(f0,1)); return dict(n=name,rpm=rpm)
os.makedirs('out',exist_ok=True)
a=follow(h,13.0,15.35,150,False) if 0 else follow(h,12.0,15.3,363,True)
print('haya 1st gear',a[::30].round(1).tolist())
b=follow(h,15.7,16.95,363,True); c=follow(h,17.25,18.2,363,True); d=follow(h,19.75,21.4,300,False)
print('2nd',b[::25].round(0).tolist(),'3rd',c[::25].round(0).tolist(),'cruise',d[::40].round(0).tolist())
e=follow(k,5,25.95,425,True); print('kawa',e[::60].round(0).tolist()); np.save('kawa.npy',e); np.save('haya.npy',a)
cut=lambda tr,a,b:tr[(tr[:,0]>=a)&(tr[:,0]<=b)]
J=[loop(h,cut(a,12.0,12.75),2500,'e25'),loop(h,cut(a,12.75,13.3),3800,'e38'),loop(h,cut(a,13.3,13.85),5900,'e59'),loop(h,cut(a,13.85,14.45),8200,'e82'),loop(h,cut(b,15.72,16.72),10700,'e107')]
g=(e[:,1]>415)&(e[:,1]<468); runs=[]; s=None
for i,v in enumerate(np.append(g,False)):
    if v and s is None: s=i
    if not v and s is not None: runs.append((i-s,s,i)); s=None
runs.sort(reverse=True); print([(r[0]/100,e[r[1],0].round(2),e[r[2]-1,0].round(2)) for r in runs[:6]])
J.append(loop(k,cut(e,15.35,16.75),11800,'e118'))
r=runs[0]; J.append(loop(k,e[r[1]:r[2]],13300,'e133'))
J.append(loop(h,cut(follow(h,19.75,21.4,248.6,False),19.8,21.35),7460,'off'))
json.dump(J,open('out/j.json','w'))
def cr(f,t0,t1,name,sr=22050,xf=1.0,rms=.12):
    x=rd(f)[int(t0*SR):int(t1*SR)]; x=resample_poly(sosfiltfilt(butter(4,9500/(SR/2),output='sos'),x),1,2); L=int((t1-t0-xf)*sr); X=len(x)-L; w=np.linspace(0,1,X); z=x[:L].copy(); z[:X]=x[:X]*np.sqrt(w)+x[L:]*np.sqrt(1-w); z*=rms/np.sqrt((z**2).mean()); z=np.tanh(z); q=wave.open('out/'+name+'.wav','wb'); q.setnchannels(1); q.setsampwidth(2); q.setframerate(sr); q.writeframes((z*32767).astype('<i2').tobytes()); q.close(); print(name,round(L/sr,1),'s')
cr('130568.wav',5,15,'crowd'); cr('397434.wav',1,10,'cheer')
