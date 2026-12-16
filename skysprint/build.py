# Builds skysprint/index.html: one self-contained page (three.js + game code inlined).
import os, re, subprocess
root = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(root, 'src')
# 1) drive the CPU racer on every built-in track to set the medal times (needs Node.js)
subprocess.run(['node', os.path.join(root, 'tools', 'bake.js')], check=True)
three = open(os.path.join(src, 'three.min.js')).read()
three = re.sub(r"^console\.warn\([^;]*?\),", "void 0,", three, count=1)
def tag(js): return '<script>' + js.replace('</script', '<\\/script') + '</script>\n'
parts = [three] + [open(os.path.join(src, f)).read() for f in ['tracks.js', 'physics.js', 'medals.js', 'render.js', 'game.js', 'editor.js']]
h = open(os.path.join(src, 'index.html')).read().replace('<!--SCRIPTS-->', ''.join(tag(p) for p in parts))
open(os.path.join(root, 'index.html'), 'w').write(h)
print('index.html', len(h), 'bytes')
