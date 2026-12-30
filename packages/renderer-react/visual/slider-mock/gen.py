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
