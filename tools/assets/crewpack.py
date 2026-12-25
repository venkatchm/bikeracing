# Packs the crew renders: one sheet for the pit wall, two for the picture-in-picture. usage: crewpack.py <renders> <out>
import sys,glob,numpy as np
from PIL import Image
from scipy import ndimage as nd
S,O=sys.argv[1],sys.argv[2]; A=np.zeros((1152,2304,4),np.uint8)
for i in range(3):
    for k in range(12): A[i*384:i*384+384,k*192:k*192+192]=np.array(Image.open(f'{S}/wall_{i}_{k:02d}.png').convert('RGBA'))
a=A[...,3]>90; ix=nd.distance_transform_edt(~a,return_distances=False,return_indices=True); A[...,:3]=A[...,:3][ix[0],ix[1]]; Image.fromarray(A).save(O+'/crew.webp',quality=88,alpha_quality=90,exact=True)
for c in('crash','joy'):
    f=sorted(glob.glob(f'{S}/tv_{c}_*.png')); W=Image.new('RGB',(640*4,360*((len(f)+3)//4)))
    for i,p in enumerate(f): W.paste(Image.open(p).convert('RGB'),(i%4*640,i//4*360))
    W.save(f'{O}/tv_{c}.webp',quality=84); print(c,len(f),W.size)
