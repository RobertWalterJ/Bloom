# Bloom app icon: a dot-matrix V60 with a domed bloom, one red drip. Cream dots on ink.
ART = [
 "...#####...",
 ".#########.",
 "###########",
 ".#########.",
 "..#######..",
 "...#####...",
 "....###....",
 ".....#.....",
 "...........",
 ".....R.....",
 "...........",
 ".#########.",
]
INK, CREAM, RED = "#1C1A15", "#EEE6D2", "#E0301E"
def svg(size, scale, rounded=False):
    rows, cols = len(ART), len(ART[0])
    pitch = size*scale/cols
    w, h = cols*pitch, rows*pitch
    ox, oy = (size-w)/2, (size-h)/2
    r = pitch*0.42
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" width="{size}" height="{size}">',
           f'<rect width="{size}" height="{size}" fill="{INK}"' + (f' rx="{size*0.22:.1f}"' if rounded else '') + '/>']
    for y,row in enumerate(ART):
        for x,c in enumerate(row):
            cx, cy = ox+(x+.5)*pitch, oy+(y+.5)*pitch
            if c == '#': out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="{CREAM}"/>')
            elif c == 'R': out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r*1.15:.2f}" fill="{RED}"/>')
            else: out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r*0.28:.2f}" fill="{CREAM}" fill-opacity=".10"/>')
    out.append('</svg>')
    return "\n".join(out)
open('icon.svg','w').write(svg(512, 0.70))          # standard icon
open('maskable.svg','w').write(svg(512, 0.56))      # art inside the maskable safe zone
open('favicon.svg','w').write(svg(64, 0.90, rounded=True))
