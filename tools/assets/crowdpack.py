import sys,glob,numpy as np
from PIL import Image
from scipy import ndimage as nd
S,O=sys.argv[1],sys.argv[2]; A=np.zeros((2048,2048,4),np.uint8)
for i in range(16):
    for k in range(8): A[(i//2)*256:(i//2)*256+256,(i%2*8+k)*128:(i%2*8+k)*128+128]=np.array(Image.open(f'{S}/{i:02d}_{k}.png').convert('RGBA'))
# spread colour into the transparent surround so that small mip levels keep clean edges
a=A[...,3]>90; idx=nd.distance_transform_edt(~a,return_distances=False,return_indices=True); rgb=A[...,:3][idx[0],idx[1]]; A[...,:3]=rgb
Image.fromarray(A).save(O+'/crowd_2k.webp',quality=86,alpha_quality=90,exact=True); Image.fromarray(A).resize((1024,1024),Image.LANCZOS).save(O+'/crowd_1k.webp',quality=86,exact=True)
