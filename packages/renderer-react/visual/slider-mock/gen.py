import re
P='#root [data-opt=%s] .hw .hw-control[role=slider][data-axis=%s]:not([data-track])>'
out=[]
def r(o,ax,sel,h):
    m={'horizontal':dict(S='left',E='right',N='bottom',F='top',L='width',C='height',dir='to right',cdir='to top'),
       'vertical':dict(S='bottom',E='top',N='right',F='left',L='height',C='width',dir='to top',cdir='to left')}[ax]
    out.append((P%(o,ax) if o!='e' else P.replace('[data-opt=%s]',':is([data-opt=e],[data-v])')%ax)+sel+'{'+re.sub(r'@(\w+)',lambda k:m[k[1]],h)+'}')
for ax in ('horizontal','vertical'):
    H=ax=='horizontal'
    ticks="background:linear-gradient(@dir,transparent calc(50% - .5px),var(--ti) 0 calc(50% + .5px),transparent 0) "+("0 0/7px 100% space no-repeat;" if H else "0 0/100% 7px no-repeat space;")
    box="@S:calc(var(--end) - 3px);@E:calc(var(--end) - 3px);@N:var(--side);@C:var(--tick);"
    dim="--ti:color-mix(in srgb,currentColor 28%,transparent);"; bright="--ti:color-mix(in srgb,currentColor 75%,transparent);"
    clip="clip-path:inset("+('0 calc((1 - var(--at))*(100% - 6px) + 2px) 0 0' if H else 'calc((1 - var(--at))*(100% - 6px) + 2px) 0 0 0')+");"
    mark="@S:calc(var(--pos) - var(--mark)/2);@L:var(--mark);@N:var(--side);@C:var(--tall);border-radius:9px;background:currentColor;"
    wash="@S:0;@L:var(--edge);@N:0;@F:0;opacity:min(1,var(--at)*200);background:linear-gradient(@dir,var(--hw-track-faint),var(--hw-track-strong));"
    r('a',ax,'.hw-ruler::before',box+ticks+dim)
    r('a',ax,'.hw-ruler::after',box+ticks+bright+clip)
    r('a',ax,'.hw-fill::before',wash+"border-@E:1px solid color-mix(in srgb,currentColor calc(38%*min(1,(1 - var(--at))*25)),transparent);box-sizing:border-box;")
    r('a',ax,'.hw-fill::after',mark)
    pct="calc(3px + var(--at)*(100% - 6px))"
    bump=f"radial-gradient(ellipse 34px 100% at {pct} 100%,#000 98%,transparent)" if H else f"radial-gradient(ellipse 100% 34px at 100% calc(100% - {pct}),#000 98%,transparent)"
    m=f"mask-image:linear-gradient(@cdir,#000 var(--tick),transparent 0),{bump};"
    d=box.replace('var(--tick)','var(--tall)')
    r('d',ax,'.hw-ruler::before',d+ticks+dim+m)
    r('d',ax,'.hw-ruler::after',d+ticks+bright+m+clip)
    r('d',ax,'.hw-fill::before',wash)
    r('d',ax,'.hw-fill::after',mark+"@C:calc(var(--tall) + 3*var(--u));")
    r('e',ax,'.hw-ruler','display:none;')
    r('e',ax,'.hw-fill::after','display:none;')
    r('e',ax,'.hw-fill::before',"@S:0;@N:0;@F:0;@L:calc(var(--end) + var(--ia,0)*(100% - 2*var(--end)));background:linear-gradient(@dir,var(--hw-track-faint),var(--hw-track-strong));transition:@L .08s ease-out;")
    r('e',ax,'.hw-ticks',"display:block;position:absolute;z-index:-1;pointer-events:none;@S:var(--end);@E:var(--end);@N:var(--side);@C:var(--tall);"+("--wx:2.5;--wy:2.2;" if H else "--wx:2.2;--wy:2.5;"))
    r('e',ax,'.hw-ticks>i',"position:absolute;@S:calc(var(--i)*100% - .5px);@N:0;@L:1px;@C:var(--tick);border-radius:2px;background:currentColor;opacity:.26;transform-origin:"+("50% 100%" if H else "100% 50%")+";")
    r('b',ax,'.hw-ruler','display:none;')
    r('b',ax,'.hw-fill','inset:var(--gap);border-radius:var(--round);corner-shape:inherit;overflow:hidden;--w:calc(var(--least) + var(--at)*(100% - var(--least)));background:color-mix(in srgb,currentColor 5%,transparent);')
    r('b',ax,'.hw-fill::before','@S:0;@L:var(--w);@N:0;@F:0;border-radius:calc(8*var(--u));background:var(--panel);')
    r('b',ax,'.hw-fill::after',"@S:calc(var(--w) - 9*var(--u));@L:3px;"+("@N:30%;@F:30%;" if H else "@N:var(--grip-in);@F:var(--grip-out);")+"border-radius:9px;background:currentColor;opacity:.85;")
    r('c',ax,'.hw-ruler::before',"@S:var(--end);@E:var(--end);@N:var(--side);@C:var(--bar);border-radius:9px;background:color-mix(in srgb,currentColor 18%,transparent);")
    r('c',ax,'.hw-ruler::after',"@S:var(--end);@L:calc(var(--pos) - var(--end));@N:var(--side);@C:var(--bar);border-radius:9px;background:currentColor;opacity:.8;")
    r('c',ax,'.hw-fill::before','display:none;')
    r('c',ax,'.hw-fill::after',"@S:calc(var(--pos) - 2px);@L:4px;@N:calc(var(--side) - 4*var(--u));@C:calc(var(--bar) + 8*var(--u));border-radius:9px;background:currentColor;")
css='\n'.join(out)+'''
#root#root :is([data-opt=e],[data-v]) .hw .hw-ticks>[data-major]{opacity:.62}
#root#root :is([data-opt=e],[data-v]) .hw .hw-ticks>[data-past]{opacity:.58}
#root#root :is([data-opt=e],[data-v]) .hw .hw-ticks>[data-past][data-major]{opacity:.95}
#root#root :is([data-opt=e],[data-v]) .hw .hw-ticks>[data-now]{opacity:1;transform:scale(var(--wx),var(--wy))}
#root#root :is([data-opt=e],[data-v]) .hw [data-end=max][data-axis=horizontal]>.hw-fill::before{width:100%;transition:width .32s cubic-bezier(.2,.8,.2,1)}
#root#root :is([data-opt=e],[data-v]) .hw [data-end=max][data-axis=vertical]>.hw-fill::before{height:100%;transition:height .32s cubic-bezier(.2,.8,.2,1)}
#root#root :is([data-opt=e],[data-v]) .hw [data-end=min][data-axis=horizontal]>.hw-fill::before{width:0%;transition:width .32s cubic-bezier(.2,.8,.2,1)}
#root#root :is([data-opt=e],[data-v]) .hw [data-end=min][data-axis=vertical]>.hw-fill::before{height:0%;transition:height .32s cubic-bezier(.2,.8,.2,1)}
:is([data-opt=e],[data-v]) .hw .hw-control[data-gradient=warmth]>.hw-fill::before{background:none!important}
[data-opt=b] .hw .hw-control[role=slider]{--gap:calc(6*var(--u));--round:calc(16*var(--u));--least:calc(15*var(--u));--grip-in:calc(14*var(--u));--grip-out:calc(100% - 42*var(--u));--panel:color-mix(in srgb,var(--hw-color) 26%,transparent)}
[data-opt=b] .hw[data-shape=capsule] .hw-control[role=slider]{--round:calc(30*var(--u));--least:calc(18*var(--u));--grip-in:34%;--grip-out:34%}
[data-opt=b] .hw[data-lit=on] .hw-control[role=slider]{--panel:color-mix(in srgb,var(--hw-lit-fill) 34%,transparent)}
[data-opt=b] .hw .hw-control[data-gradient=warmth]{--panel:#ffffff2e}
#root [data-opt=d] .hw[data-shape=capsule] .hw-control[role=slider]{--tall:calc(10*var(--u))}
[data-opt=c] .hw .hw-control[role=slider]{--bar:calc(5*var(--u))}
:is([data-opt=a],[data-opt=d]) .hw .hw-control[data-gradient=warmth]>.hw-fill::before{background:none!important}
/* A wide tile's words sit on the bottom edge, so they step up to clear the ruler. */
:is([data-opt=a],[data-opt=c],[data-opt=d],:is([data-opt=e],[data-v])) .hw:not([data-shape=capsule]) .hw-control[data-axis=horizontal]>[data-arranged]{margin-bottom:calc(28*var(--u))}
:is([data-opt=a],[data-opt=c],[data-opt=d],:is([data-opt=e],[data-v])) .hw[data-shape=capsule] .hw-control[data-axis=vertical]>[data-arranged]{margin-inline:calc(4*var(--u)) calc(20*var(--u))}
[data-opt=b] .hw[data-shape=capsule] .hw-control[data-axis=vertical]>[data-arranged]{margin-block:calc(26*var(--u))}
[data-opt=b] .hw[data-shape=capsule] .hw-control[data-axis=horizontal]>[data-arranged]{margin-inline:calc(30*var(--u)) calc(24*var(--u))}
#root .hw .hw-ticks-mirror{display:none}
#root#root [data-v] .hw[data-shape=capsule] .hw-control[data-axis=vertical]>[data-arranged]{margin-inline:calc(16*var(--u))}
/* 1. One ruler at the edge, a smaller number. */
[data-v="1"] .hw .hw-control[role=slider][data-axis=vertical],[data-v="2"] .hw .hw-control[role=slider][data-axis=vertical]{--side:calc(8*var(--u))!important}
#root#root :is([data-v="1"],[data-v="2"]) .hw [data-axis=vertical]>.hw-ticks{--wx:1.9}
/* Raised fills: the tile goes dark, and the level is a lit piece lying on it. It covers the words, and a copy of them in
   the fill's own ink is clipped to it, so they read on both sides of its edge. */
.hw-over{display:none}
#root [data-r] .hw .hw-control[role=slider]:not([data-gradient]){--edge2:calc(var(--end) + var(--ia,0)*(100% - 2*var(--end)) + 7*var(--u))}
#root [data-r] .hw .hw-control[role=slider][data-end=max]:not([data-gradient]){--edge2:100%}
#root [data-r] .hw .hw-control[role=slider][data-end=min]:not([data-gradient]){--edge2:0%}
#root#root#root [data-r] .hw .hw-control:not([data-gradient])>.hw-fill{z-index:1}
#root#root#root [data-r] .hw .hw-control:not([data-gradient])>.hw-ticks{z-index:3}
#root#root#root [data-r] .hw .hw-control[data-axis=horizontal]:not([data-gradient])>.hw-fill::before{width:var(--edge2);border-radius:0 calc(9*var(--u)) calc(9*var(--u)) 0;background:var(--lift);box-shadow:var(--lift-shadow)}
#root#root#root [data-r] .hw .hw-control[data-axis=vertical]:not([data-gradient])>.hw-fill::before{height:var(--edge2);border-radius:calc(9*var(--u)) calc(9*var(--u)) 0 0;background:var(--lift);box-shadow:var(--lift-shadow)}
#root#root#root [data-r] .hw .hw-control[data-end]:not([data-gradient])>.hw-fill::before{opacity:1}
#root#root#root [data-r] .hw .hw-control[data-end=min]:not([data-gradient])>.hw-fill::before{box-shadow:none}
#root#root [data-r] .hw .hw-control:not([data-gradient])>.hw-over{display:flex;flex-direction:column;align-items:center;justify-content:center;position:absolute;inset:0;z-index:2;pointer-events:none;color:var(--hw-primary);
  --hw-primary:var(--on);--hw-secondary:color-mix(in srgb,var(--on) 74%,transparent);--hw-ink:var(--on);--hw-glyph:var(--on-icon);transition:clip-path .08s ease-out}
#root#root [data-r] .hw .hw-control[data-axis=horizontal]>.hw-over{clip-path:inset(0 calc(100% - var(--edge2)) 0 0)}
#root#root [data-r] .hw .hw-control[data-axis=vertical]>.hw-over{clip-path:inset(calc(100% - var(--edge2)) 0 0 0)}
#root#root [data-r] .hw .hw-control:is([data-end=min],[data-end=max])>.hw-over{transition:clip-path .32s cubic-bezier(.2,.8,.2,1)}
#root#root [data-r] .hw .hw-control>.hw-over svg{color:var(--on-icon)}
[data-r] .hw .hw-over>[data-arranged]{margin:calc(14*var(--u));pointer-events:none}
[data-r] .hw[data-shape=capsule] .hw-over>[data-arranged]{margin:calc(16*var(--u))}
[data-r] .hw:not([data-shape=capsule]) .hw-control[data-axis=horizontal]>.hw-over>[data-arranged]{margin-bottom:calc(28*var(--u))}
#root#root#root [data-r] .hw .hw-control:not([data-gradient]):not([data-end=min])>.hw-ticks>:is([data-past],[data-now]){background:var(--on)}
[data-r] .hw{--on:var(--hw-lit-ink);--on-icon:var(--hw-lit-icon);--lift:linear-gradient(var(--hw-lit-top),var(--hw-lit-bottom));
  --lift-shadow:inset 0 1px #ffffffb3,inset 0 0 0 1px #ffffff40,0 0 calc(5*var(--u)) #0000008c,0 0 calc(26*var(--u)) color-mix(in srgb,var(--hw-lit-edge) 42%,transparent)}
[data-r] .hw[data-theme=light]{--lift-shadow:inset 0 1px #ffffffd9,inset 0 0 0 1px #ffffff73,0 0 calc(5*var(--u)) #00000040,0 0 calc(18*var(--u)) color-mix(in srgb,var(--hw-lit-edge) 45%,transparent)}
/* The tile under the fill goes back to the theme's own finish and ink while lit. */
#root [data-r] .hw[data-lit=on]:has(>.hw-control[role=slider]){--hw-primary:#fafafc;--hw-secondary:#bac0c9;--hw-ink:white;--hw-glyph:oklch(from var(--hw-lit-key) .86 min(c,.1) h);--hw-highlight:#ffffff1f;
  --hw-satin-top:var(--back-top,#242529);--hw-satin-bottom:var(--back-bottom,#18191c);--hw-rim-start:#ffffff2e;--hw-rim-mid:#ffffff08;--hw-rim-end:#ffffff14;color-scheme:dark;
  box-shadow:inset 0 1px var(--hw-highlight),inset 0 0 0 1.5px transparent,var(--hw-shadow)}
#root [data-r] .hw[data-lit=on][data-surface=glass]:has(>.hw-control[role=slider]){--hw-satin-top:color-mix(in srgb,var(--back-top,#141518) 85%,transparent);--hw-satin-bottom:color-mix(in srgb,var(--back-bottom,#141518) 85%,transparent)}
#root#root [data-r] .hw[data-lit=on][data-theme=light]:has(>.hw-control[role=slider]){--hw-primary:#101214;--hw-secondary:#44464e;--hw-ink:black;--hw-glyph:var(--hw-lit-icon);--hw-highlight:#ffffffe6;
  --hw-satin-top:var(--back-top,#f3f3f1);--hw-satin-bottom:var(--back-bottom,#e2e2df);--hw-rim-start:white;--hw-rim-mid:#ffffff40;--hw-rim-end:#ffffffb3;color-scheme:light}
/* 2. The tile keeps a deep shade of the light's own colour. */
[data-r="2"] .hw{--back-top:oklch(from var(--hw-lit-key) .36 min(c,.055) h);--back-bottom:oklch(from var(--hw-lit-key) .28 min(c,.05) h)}
[data-r="2"] .hw[data-theme=light]{--back-top:oklch(from var(--hw-lit-key) .945 min(c,.03) h);--back-bottom:oklch(from var(--hw-lit-key) .9 min(c,.04) h)}
/* 3. The tile is the lit colour turned down, so one dark ink reads across both. Others get a deeper raised tone. */
[data-r="3"] .hw{--back-top:oklch(from var(--hw-lit-key) .7 min(c,.075) h);--back-bottom:oklch(from var(--hw-lit-key) .62 min(c,.075) h)}
[data-r="3"] .hw[data-theme=light]{--back-top:oklch(from var(--hw-lit-key) .82 min(c,.06) h);--back-bottom:oklch(from var(--hw-lit-key) .77 min(c,.065) h)}
#root#root#root [data-r="3"] .hw[data-lit=on]:has(>.hw-control[role=slider]){--hw-primary:var(--hw-lit-ink);--hw-secondary:color-mix(in srgb,var(--hw-lit-ink) 80%,transparent);--hw-ink:var(--hw-lit-ink);--hw-glyph:var(--hw-lit-ink)}
[data-r="3"] .hw[data-lit=on]{--lift:linear-gradient(oklch(from var(--hw-lit-key) .95 min(c,.045) h),oklch(from var(--hw-lit-key) .885 min(c,.07) h))}
[data-r="3"] .hw[data-theme=dark]:not([data-lit=on]){--lift:linear-gradient(oklch(from var(--hw-lit-key) .5 min(c,.075) h),oklch(from var(--hw-lit-key) .4 min(c,.065) h));--on:#fafafc;--on-icon:#fafafc;
  --lift-shadow:inset 0 1px #ffffff52,inset 0 0 0 1px #ffffff1a,0 0 calc(8*var(--u)) #000000b3}
/* 2. A ruler on both edges. */
#root#root [data-v="2"] .hw [data-axis=vertical]>.hw-ticks-mirror{display:block;right:auto;left:var(--side)}
#root#root [data-v="2"] .hw [data-axis=vertical]>.hw-ticks-mirror>i{right:auto;left:0;transform-origin:0 50%}
/* 3. One centred ruler between the icon and the number. */
#root [data-opt][data-v="3"] .hw[data-shape=capsule] .hw-control[role=slider][data-axis=vertical]{--end:calc(52*var(--u))}
#root#root [data-v="3"] .hw [data-axis=vertical]>.hw-ticks{right:0;left:0;width:auto;--wx:2.2}
#root#root [data-v="3"] .hw [data-axis=vertical]>.hw-ticks>i{right:calc(50% - 6*var(--u));width:calc(12*var(--u));transform-origin:50% 50%}
'''
f=__file__.replace('gen.py','sliders.css'); s=open(f).read().split('/*GEN*/')[0].rstrip()
open(f,'w').write(s+'\n/*GEN*/\n'+css)
