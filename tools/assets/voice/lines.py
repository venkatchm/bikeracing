# The commentary script, written the way people talk when they are watching. L: lead commentator, X: expert beside them. Third field: excitement, 0 calm to 1 shouting.
N={1:'Reiko',2:'Ferrandi',3:'Aldane',4:'Strand',5:'Marran',6:'Arata',7:'Vasko',8:'Oduya',9:'Hart'}
L=[]
def a(id,who,k,t): L.append((id,who,k,t))
def many(p,who,k,ts):
    for i,t in enumerate(ts): a(f'{p}{i}',who,k,t)
many('grid','L',.35,["Right then, here we go. Visors down, first gear. Valdoro is holding its breath.","Well, this is it. The grid's all clear now, and you can just feel the tension.","Okay, eyes on those red lights now. Any second."])
many('gridx','X',.2,["Look how low the bikes are sitting. That's the ride height device, squashing it down for the launch.","It's all in the left hand now. Get that clutch right, and you've won half the battle."])
many('go','L',1,["Lights out! And away we go!","And they're off! Oh, that is a cracking start!","Go, go, go! We are racing at Valdoro!"])
many('turn1','L',.85,["Down to turn one now, and, oh, they are all in there together!","Here comes the first corner! Who's going to blink?"])
many('mepass','L',.9,["Oh, yes! The Halvorn's through!","Look at that! Straight up the inside! Brilliant!","Have some of that! The Halvorn goes by!","Oh, that is a lovely move! Twenty seven's through!"])
many('melost','L',.65,["Oh, no, that's a place gone for the Halvorn.","And there goes one past number twenty seven.","Ah, lost the spot there. Got to respond."])
many('melead','L',1,["The Halvorn leads! The Halvorn leads the race! Oh, my word!","Into the lead! Number twenty seven! Unbelievable!"])
many('passx','X',.4,["Ha! So late on the brakes. That's just brave, that is.","Yeah, didn't see that one coming, did they? Lovely and clean.","See, that's the slipstream. Sit there, wait, wait, and then just pull out.","Got it stopped, too. That's the hard bit."])
many('medown','L',1,["Oh, no! No, no, no! The Halvorn's down!","Oh, that's a big one! Twenty seven is in the gravel!","Down! The Halvorn's down! Oh, that is heartbreaking!"])
many('downx','X',.25,["Oh, look at the crew. Look at their faces. That hurts.","Yeah, you just feel for the whole team there, don't you.","I think the front just folded. No warning at all."])
many('back','L',.6,["And up again! Back on the bike! Go on!","Okay, okay, up and running again. Good stuff."])
many('touch','L',.9,["Ooh! They touched! Did you see that?","Elbows out! Oh, that was close!"])
many('chase','L',.6,["Oh, the Halvorn's all over the back of that bike. This is coming.","There is nothing in it! You could throw a blanket over them!","Closer, closer, closer. It's got to be this lap, surely."])
many('press','L',.55,["Uh oh, somebody's right there behind the Halvorn.","There's pressure from behind here. Real pressure. Don't look back!"])
many('colour','X',.25,["Look at the head. Right down by the mirror. Honestly, how do they do that?","See the leg come off? It just steadies everything on the brakes. Feels lovely, actually.","It's like a train through here, isn't it? Nose to tail.","You want to open the throttle so badly here. But you've got to wait. Just wait."])
many('clear','L',.25,["Bit of clear road now for the Halvorn. Just breathe, find the rhythm.","That's nice, that. Smooth, tidy. Number twenty seven looks really comfortable."])
a('laps2','L',.5,"Two to go! Just two laps to go!"); a('laps3','L',.4,"Three laps left, then."); many('last','L',.9,["Last lap! Here we go! This is it!","One lap! One lap to go! Now or never!"])
many('mewin','L',1,["Yes! The Halvorn wins it! Oh, what a ride! What a ride!","They've done it! Number twenty seven wins at Valdoro! Incredible!"])
many('mepodium','L',.9,["It's a podium! The Halvorn's on the podium! Get in!","Over the line, and that's a podium! Oh, brilliant stuff!"])
many('mefin','L',.45,["And there's the flag for the Halvorn. Tough race, that.","Across the line comes twenty seven. Had to work hard for that one."])
a('best0','L',.7,"Oh, that is quick! That's a personal best!"); a('solo0','L',.3,"Right, just us and the track, then. Let's see what we've got.")
many('wheelie','L',.85,["Over the crest, and the front wheel's in the air! Look at that!","Whoa! Up comes the front! That is right on the edge!","Oh, it goes light over the top there! What a sight!"])
many('wall','L',.9,["Straight into the tyres! They've gone everywhere!","Oh, that's a hefty one! The tyre wall did its job there."])
many('hill','X',.3,["This bit's like a roller coaster. Up, over, and your stomach just drops.","You can't see over this crest. You just have to know what's there."])
P=["{n}'s through! Oh, nicely done!","Up the inside goes {n}! Yes!","Here comes {n}! And that's the place!"]; D=["{n}'s down! Oh, no, {n} is down!","Oh! {n}! {n}'s gone down!","And that's {n} in the gravel! Oh dear!"]; B=["Past {n}! The Halvorn's past {n}!","And {n} gets done by the Halvorn! Lovely!","See you later, {n}! The Halvorn's by!"]
for k,n in N.items():
    a(f'pass_{k}_0','L',.75,P[k%3].format(n=n)); a(f'pass_{k}_1','L',.75,P[(k+1)%3].format(n=n)); a(f'lead_{k}','L',.9,f"{n} takes the lead! {n} leads the race!"); a(f'leads_{k}','L',.35,[f"Still {n} out front, then. Looking pretty calm about it.",f"And {n} still leads. For now."][k%2]); a(f'down_{k}','L',.95,D[k%3].format(n=n)); a(f'by_{k}','L',.85,B[k%3].format(n=n)); a(f'win_{k}','L',.95,f"{n} wins! {n} wins it at Valdoro!"); a(f'behind_{k}','L',.5,[f"Oh, {n}'s right there. Right behind the Halvorn.",f"Watch {n} here. That's getting very close."][k%2])
# Flags, weather, tyres, rivals' stories and the podium.
many('yellow','L',.6,["Yellow flags! Yellow flags are out! Careful now.","And the yellows are waving. Somebody's in trouble up ahead."])
many('rainon','L',.7,["Oh, hang on. Is that rain? It is! The rain is here!","Here comes the rain! This changes everything!"])
many('rainx','X',.35,["Slick, shiny, no grip. You ride this on tiptoe, honestly.","Stay off the painted kerbs in this. They're like ice."])
many('rainoff','L',.45,["The rain's stopping. The track will start to dry now.","And it's easing off, look. Who's going to be brave first?"])
many('wetgrid','L',.45,["It's soaking wet at Valdoro. This is going to be a survival race."])
many('worn','X',.35,["Those tyres are getting tired now. You can see the bike moving around.","The grip's just going away, lap by lap. It's all about hands now."])
many('hurt','X',.35,["That bike's a bit bent after the crash. It won't pull like it did."])
many('chequer','L',.8,["The chequered flag is ready. Bring it home!","Final corners! The chequered flag is waiting!"])
many('ceremony','L',.6,["And here they are, on the podium at Valdoro! Listen to that crowd!"])
many('champ','L',1,["Top step of the podium, the Halvorn! What a champion! What a day!","There's your winner! Number twenty seven! Lift that trophy!"])
many('spray','X',.6,["Ha! Here comes the fizz! Oh, somebody's getting soaked!","Enjoy that. Honestly, there is no better feeling in the world."])
STORY={1:"Keep an eye on Reiko today. Leading the championship, and riding like it.",2:"Ferrandi crashed out of the last two races. A finish would do nicely.",3:"Aldane says this is the final season. One more win, please.",4:"Strand loves the rain. If those clouds open, watch out.",5:"Marran only knows one speed, and it's flat out. It doesn't always end well.",6:"Arata, so smooth. Never seems to be in a hurry, and always there at the end.",7:"Vasko is back after a broken collarbone. That's a brave ride already.",8:"Oduya, nineteen years old, first full season. No fear at all.",9:"Hart grew up ten minutes from here. That whole stand is family."}
for k,n in N.items(): a(f'story_{k}','X',.25,STORY[k]); a(f'out_{k}','L',.6,[f"And that's the end of the race for {n}. What a shame.",f"{n} is out. Walking away, thankfully."][k%2])

many('collide','L',1,["Oh, contact! Contact! There are bikes down!","They've collided! Oh no, that is a nasty one!","Taken out! Not their fault at all! Oh, that is so unlucky!"])
many('bits','X',.4,["There are bits of motorcycle all over the road. Mind your tyres.","That wing's snapped clean off. Look at it, tumbling down the road."])
many('meout','L',.8,["And that's the end of the race for the Halvorn. Oh, what a shame."])

# Two lines the voice model garbled, said another way.
L=[(i,w,k,{'by_6':"There goes Arata! And the Halvorn's by!",'pass_2_0':"Look at Ferrandi! Up the inside, and through!"}.get(i,t)) for i,w,k,t in L]
