import re
import os
import subprocess
root=os.path.dirname(os.path.abspath(__file__))
d=os.path.join(root,'src')+'/'
# 1) pre-compute the CPU record drivers (times + replay lines) into src/bots.js
subprocess.run(['node',os.path.join(root,'tools','bake.js')],check=True,stdout=subprocess.DEVNULL)
h=open(d+'index.html').read()
three=open(d+'three.min.js').read()
three=re.sub(r"^console\.warn\([^;]*?\),","void 0,",three,count=1)
# cannon-es physics (CommonJS build) wrapped so it runs in the page as window.CANNON
cannon=open(d+'cannon.cjs.js').read()
cannon='(function(){var exports={};var require=function(){return {performance:window.performance};};\n'+cannon+'\nwindow.CANNON=exports;})();'
def tag(js): return '<script>'+js.replace('</script','<\\/script')+'</script>\n'
sim=tag(cannon)+tag(open(d+'sim.js').read())+tag(open(d+'bots.js').read())
h=h.replace('<!--THREE-->',tag(three)).replace('<!--SIM-->',sim).replace('<!--RENDER-->',tag(open(d+'render.js').read())).replace('<!--GAME-->',tag(open(d+'game.js').read()))
open(os.path.join(root,'index.html'),'w').write(h)
print(len(h))
