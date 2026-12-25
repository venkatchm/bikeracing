# Reference voices are themselves synthetic, so no real person's voice is copied.
import sys,soundfile as sf
from kokoro_onnx import Kokoro
k=Kokoro(sys.argv[1]+'/model.onnx',sys.argv[1]+'/voices.bin'); O=sys.argv[2]
for n,v,sp,t in (('L_daniel','bm_daniel',1.15,"Oh, what a start that is! Three of them, side by side, down into the first corner! Who is going to blink first? Unbelievable! Oh, that is absolutely brilliant riding!"),('L_fable','bm_fable',1.12,"Oh, what a start that is! Three of them, side by side, down into the first corner! Who is going to blink first? Unbelievable! Oh, that is absolutely brilliant riding!"),('X_george','bm_george',1.0,"Yeah, it's a funny one, this corner. You want to get on the throttle early, but you've got to be patient. Honestly, it catches so many people out, year after year.")):
    a,r=k.create(t,voice=v,speed=sp,lang='en-gb'); sf.write(f'{O}/ref_{n}.wav',a,r); print(n,round(len(a)/r,1))
