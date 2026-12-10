import subprocess, numpy as np, glob, os
for p in sorted(glob.glob('audio/bed_*.mp3'))+['audio/engine_loop.mp3','audio/hole_loop.mp3','audio/boost_loop.mp3']:
    raw=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','1','-'],capture_output=True).stdout
    x=np.frombuffer(raw,np.float32); print(os.path.basename(p), 'rms dB', round(20*np.log10(np.sqrt((x**2).mean())),1))
