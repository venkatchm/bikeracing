# Speaks the script with Chatterbox (MIT) on this computer. Several takes per line; keeps the liveliest one that a speech recogniser still understands.
# usage: make.py <chatterbox weights> <out dir> <whisper dir> <reference L.wav> <reference X.wav> [ids,comma] [takes]
import sys,os,re,json,difflib,numpy as np,torch,soundfile as sf
from scipy import signal
M,O,WD,RL,RX=sys.argv[1:6]; only=set(sys.argv[6].split(',')) if len(sys.argv)>6 and sys.argv[6] else None; takes=int(sys.argv[7]) if len(sys.argv)>7 else 3
g={}; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'lines.py')).read(),g)
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
tts=ChatterboxTTS.from_local(M,'mps' if torch.backends.mps.is_available() else 'cpu'); asr=WhisperModel('small.en',device='cpu',compute_type='int8',cpu_threads=6,download_root=WD); r=tts.sr
P='Motorcycle race at Valdoro. The Halvorn, number twenty seven, Reiko, Ferrandi, Aldane, Strand, Marran, Arata, Vasko, Oduya, Hart.'
norm=lambda s:re.sub(r"[^a-z0-9 ]",'',s.lower().replace('-',' ').replace('27','twenty seven')).split()
def pitch(a):
    """Spread of the voice's pitch in semitones: a flat reading is about 2 to 3, an excited person well above."""
    x=signal.resample_poly(a,1,2); q=r//2; f=[]
    for i in range(0,len(x)-q//20,q//50):
        w=x[i:i+q//20]; w=w-w.mean(); e=(w*w).sum()
        if e<1e-3*len(w)*.1: continue
        c=np.correlate(w,w,'full')[len(w)-1:]; lo,hi=q//420,q//75; k=lo+int(np.argmax(c[lo:hi])); 
        if c[k]>.5*c[0]: f.append(12*np.log2(q/k/100))
    return (float(np.percentile(f,90)-np.percentile(f,10)),float(np.median(f))) if len(f)>8 else (0.,0.)
if __name__=='__main__':
    log=json.load(open(O+'/log.json')) if os.path.exists(O+'/log.json') else {}
    for id,who,e,t in g['L']:
        if (only and id not in only) or (not only and os.path.exists(f'{O}/{id}.wav')): continue
        best=None
        for k in range(takes):
            torch.manual_seed(1000*k+77+sum(map(ord,id))); w=tts.generate(t,audio_prompt_path=RL if who=='L' else RX,exaggeration=.5+.45*e,cfg_weight=.5-.2*e,temperature=.8).squeeze().cpu().numpy().astype(np.float64)
            on=np.where(np.abs(w)>.02*np.abs(w).max())[0]; w=w[max(0,on[0]-int(.02*r)):on[-1]+int(.08*r)]; s,_=asr.transcribe(signal.resample_poly(w,2,3).astype(np.float32),beam_size=1,language='en',initial_prompt=P); h=' '.join(x.text for x in s); m=difflib.SequenceMatcher(None,norm(t),norm(h)).ratio(); p,mid=pitch(w); rate=len(norm(t))/(len(w)/r)
            sc=3*min(m,.93)+.05*min(p,14)-(1 if rate<1.6 or rate>6 else 0)
            if best is None or sc>best[0]: best=(sc,w,m,p,mid,rate,h)
        sc,a,m,p,mid,rate,h=best
        a=signal.sosfilt(signal.butter(2,110,'highpass',fs=r,output='sos'),a); a=a+signal.sosfilt(signal.butter(2,[2000,5500],'bandpass',fs=r,output='sos'),a)*.35 # presence, like a commentary microphone
        env=np.sqrt(signal.lfilter([.004],[1,-.996],a*a)+1e-7); a=a*(env/env.max()+.06)**-.3; a/=np.sqrt((a*a).mean())/.13; a=np.tanh(a*1.05)*.9; n=100; a[:n]*=np.linspace(0,1,n); a[-1200:]*=np.linspace(1,0,1200); sf.write(f'{O}/{id}.wav',a.astype(np.float32),r)
        log[id]=dict(match=round(m,2),pitch=round(p,1),mid=round(mid,1),rate=round(rate,1),secs=round(len(a)/r,2),heard=h.strip()); json.dump(log,open(O+'/log.json','w')); print(id,log[id],flush=True)
