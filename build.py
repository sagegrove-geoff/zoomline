import re
import os
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'src')+'/'
h=open(d+'index.html').read()
three=open(d+'three.min.js').read()
three=re.sub(r"^console\.warn\([^;]*?\),","void 0,",three,count=1)
def tag(js): return '<script>'+js.replace('</script','<\\/script')+'</script>\n'
h=h.replace('<!--THREE-->',tag(three)).replace('<!--SIM-->',tag(open(d+'sim.js').read())).replace('<!--RENDER-->',tag(open(d+'render.js').read())).replace('<!--GAME-->',tag(open(d+'game.js').read()))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'index.html'),'w').write(h)
print(len(h))
