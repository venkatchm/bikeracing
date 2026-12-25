"""Track engine speed in the recordings and cut seamless constant-rpm loops."""
import wave,numpy as np,sys
from scipy.signal import butter,sosfiltfilt,resample_poly
SR=44100
def rd(f): w=wave.open(f); return np.frombuffer(w.readframes(w.getnframes()),np.int16)/32768.
def track(x,t0,t1,f0,lo,hi,n=4096,hop=441,harm=8):
    """Follow the 4-cylinder firing frequency by harmonic sum, with continuity."""
    T=np.arange(t0,t1,hop/SR); out=[]; f=f0; win=np.hanning(n); 
    for t in T:
        i=int(t*SR)-n//2; s=x[max(0,i):max(0,i)+n]; 
        if len(s)<n: break
        X=np.abs(np.fft.rfft(s*win,n*4)); X=np.log1p(X/ (X.mean()+1e-9)); c=np.linspace(max(lo,f*.955),min(hi,f*1.045),61); sc=[sum(X[int(round(k*q*n*4/SR))]*(1 if q==int(q) else .35) for q in(.5,1,1.5,2,3,4,5,6)[:harm] if k*q*n*4/SR<len(X)-1) for k in c]; f=c[int(np.argmax(sc))]; out.append((t,f))
    return np.array(out)
if __name__=='__main__':
    h=rd('49326.wav'); k=rd('428191.wav')
    # starting guess: strongest firing line at the given time
    for nm,x,t0,t1,lo,hi in(('haya',h,13.0,18.3,60,420),('kawa',k,8.0,26.5,250,560)):
        best=None
        for g in np.arange(lo,hi,6):
            t=track(x,t1-.5,t1-.4,g,lo,hi); i=int((t1-.5)*SR); X=np.abs(np.fft.rfft(x[i-4096:i+4096]*np.hanning(8192))); fr=t[-1,1]; s=sum(np.log1p(X[int(round(fr*q*8192/SR))]) for q in(1,2,3,4))-.6*sum(np.log1p(X[int(round(fr*q*8192/SR))]) for q in(.75,1.25,1.75)); 
            if best is None or s>best[0]: best=(s,fr)
        print(nm,'end firing freq',best)
        X=np.abs(np.fft.rfft(x[int((t1-.6)*SR):int((t1-.6)*SR)+16384]*np.hanning(16384))); pk=[(round(i*SR/16384,1),round(20*np.log10(X[i]),0)) for i in range(20,1100) if X[i]==X[max(0,i-12):i+13].max()]; print(sorted(pk,key=lambda p:-p[1])[:14])
