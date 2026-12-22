import bpy as b,os
from mathutils import Vector as V,Quaternion as Q
from math import *
os.chdir(os.path.dirname(os.path.abspath(__file__)))
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene;s.render.fps=60
b.ops.import_scene.gltf(filepath=os.path.abspath('SIFENG_DJ.glb'))
a=next(x for x in s.objects if x.type=='ARMATURE')
assert not a.animation_data and not any(p.constraints for p in a.pose.bones)
B=a.pose.bones
def ease(x):
 x=min(1,max(0,x));return x*x*(3-2*x)
def rot(axis,x):return Q({'X':(1,0,0),'Y':(0,1,0),'Z':(0,0,1)}[axis],x)
def aim(n,v):
 p=B[n].bone
 return (p.tail_local-p.head_local).rotation_difference(V(v))
names=['Stride','Stag','Whip','Turn','Fever','Listen','Ascend','Step']
s.frame_end=1+60*len(names)
last={}
for f in range(s.frame_end):
 s.frame_set(f+1)
 clip=min(len(names)-1,f//60);u=(f-60*clip)/60
 if f%60==0 and f+1<s.frame_end:s.timeline_markers.new(names[clip],frame=f+1)
 def ramp(x,y):return ease((u-x)/(y-x))
 t=ramp(.20,.92)
 air=ramp(.22,.54)*(1-ramp(.66,1))
 dip=ramp(0,.13)*(1-ramp(.14,.31))
 if clip in (4,5):air=sin(pi*u)**2;dip=0
 turn=2*pi*t if clip==3 else 2*pi*ease(u) if clip==4 else (-.55 if clip==2 else .32)*air
 if clip==0:
  # Turn the pelvis toward travel. The leading knee rises before the heel swings through.
  drive=ramp(.22,.53)*(1-ramp(.63,.96))
  reach=ramp(.36,.67)*(1-ramp(.72,.96))
  trail=ramp(.29,.61)*(1-ramp(.65,.98))
  turn=.65*ramp(.22,.53)*(1-ramp(.67,.995))
 yaw=rot('Z',turn);D={}
 def put(n,q):
  p=B[n];r=p.bone.matrix_local.to_quaternion()
  l=r.inverted() @ (D.get(p.parent.name,Q()).inverted() if p.parent else Q()) @ q @ r
  if n in last and l.dot(last[n])<0:l.negate()
  last[n]=l.copy();p.rotation_quaternion=l;p.keyframe_insert('rotation_quaternion');D[n]=q
 put('Root',yaw)
 bend=.29+.55*dip-.25*air
 lean=[.18,-.22,-.42,.02,.03,.32,-.36,.14][clip]
 roll=[.04,.19,.43,-.06,.1,-.3,0,-.16][clip]
 chest=yaw@rot('X',.15+.42*dip+air*(lean-.15))@rot('Y',roll*air)
 if clip==0:chest=rot('Z',-.49*drive)@chest
 put('Hips',yaw)
 for n in ['Spine','Spine1','Chest']:put(n,chest)
 put('Neck',chest);put('Head',chest@rot('X',-.09-.23*dip-.24*air)@rot('Z',-.54*sin(turn)+.16*air))
 for i,k in [(1,'.L'),(-1,'.R')]:
  put('Shoulder'+k,chest)
  raised=(i*.55,-.13,1);wide=(i,-.17,.08)
  up,fore=[
   ((.18,-.87,.53),(-.13,-.79,.68)) if i==1 else ((-.61,.83,-.25),(-.45,.91,.05)),
   ((i*.6,-.22,1),(-i*.6,-.14,1)),
   ((i,-.17,.92*i),(i,-.12,.8*i)),
   ((i*.31,-1,-.12),(-i,-.36,.38)),
   (raised,(-i*.5,-.28,1)),
   ((.88,-.46,-.34),(-.55,-.12,1)) if i==1 else ((-.7,-.18,-.8),(.16,-.65,-.5)),
   (raised,(.27*i,-.14,1)),
   (wide,wide)][clip]
  def arm(n,base,target):
   swing=ramp(.18,.55)*(1-ramp(.68,.99)) if clip==0 else air
   v=V(base).lerp(V(target),swing)
   put(n+k,yaw@aim(n+k,v))
  arm('UpperArm',(i,-.24+.85*dip,-.46-.29*dip),up)
  arm('Forearm',(i,-.28+.69*dip,-.18-.39*dip),fore)
  arm('Hand',(i,-.2,-.27),fore)
  if clip==0:
   # Absolute angles in the sagittal plane. Preserve a soft knee at full reach.
   if i==1:
    hip=-bend-1.42*drive
    shin=bend+.32*drive-1.02*reach
    ankle=.42*drive-.58*reach
   else:
    hip=-bend+.49*trail
    shin=bend+1.36*trail
    ankle=1.59*trail
   for n,theta in [('Thigh',hip),('Shin',shin)]:
    v=V((i*(.013+.04*air),sin(theta),-cos(theta)))
    put(n+k,yaw@aim(n+k,v))
   foot=yaw@rot('X',ankle)
   put('Foot'+k,foot);put('Toe'+k,foot)
   continue
  leg,shin=[
   None,
   ((.8,-.7,.12),(-.77,.54,-.38)) if i==1 else ((-.64,.35,-.8),(-.78,.63,-.65)),
   ((.43,-1,.46),(.22,-1,.4)) if i==1 else ((-.23,.5,-1),(-.2,.74,-1)),
   ((.71,-.73,-.09),(-.6,.58,-.68)) if i==1 else ((0,0,-1),(0,0,-1)),
   ((.69,-.68,-.24),(-.58,.51,-.7)) if i==1 else ((0,0,-1),(0,0,-1)),
   ((i*.11,-.4,-1),(i*.02,.4,-1)),
   ((i*.38,.18,-1),(i*.48,.6,-1)),
   ((i*.45,-.94,-.19),(-i*.42,.44,-.8)) if i<0 else ((0,0,-1),(0,0,-1))][clip]
  for n,target,d in [('Thigh',leg,-1),('Shin',shin,1)]:
   v=V((.013*i,d*sin(bend),-cos(bend))).lerp(V(target).normalized(),air)
   put(n+k,yaw@aim(n+k,v))
  ft=yaw@rot('X',air*(0 if clip==5 or (clip==4 and i==-1) else .95))
  put('Foot'+k,ft);put('Toe'+k,ft)
 # Solve root offset from planted ankle after posing, travel is owned by the game.
 p=B['Root'];p.location=(0,0,0);b.context.view_layer.update()
 ankle=B['Foot.R'].head
 h=.101-ankle.z
 x=y=0
 if clip==4:
  delta=V((-.107,0,0))-ankle;x,y=delta.x,delta.y
 elif clip!=5:h=(.101-ankle.z)*(1-air)
 p.location=p.bone.matrix_local.to_quaternion().inverted()@V((x,y,h))
 p.keyframe_insert('location')
a.animation_data.action.name='Drop'
s.frame_set(1)
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('Drop.blend'))
b.ops.export_scene.gltf(filepath=os.path.abspath('../assets/drop.glb'),export_animation_mode='ACTIVE_ACTIONS',export_force_sampling=True,export_frame_range=True)

