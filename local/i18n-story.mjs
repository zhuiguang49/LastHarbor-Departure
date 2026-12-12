// Each entry follows its source cue, with | marking a paragraph break.
// Keep chapter and cue identifiers out of rendered copy.
import { campaignCh1Opening, campaignCh1Arrival, campaignCh1Guard } from './campaign-ch1-dialogue.mjs'
import { campaignCh2Opening } from './campaign-ch2-dialogue.mjs'
import { campaignCh3Opening, campaignCh3Testimony, campaignCh3Radio } from './campaign-ch3-dialogue.mjs'
import { campaignCh4Opening, campaignCh4Dossier, CH4_DOSSIER_FIELD_LABELS } from './campaign-ch4-dialogue.mjs'
import { campaignCh5Opening, campaignCh5Power, campaignCh5Control, campaignCh5Fault } from './campaign-ch5-dialogue.mjs'

export const story = {}
function cards(id, cues, translations) {
  if (cues.length !== translations.length) throw Error('Cue count changed in ' + id)
  cues.forEach(({who, text}, i) => {
    const key = id + '.' + (i + 1), [heading, body] = translations[i]
    const title = (who.match(/^\d+ \/ \d+ · /)?.[0] || '') + heading
    const source = text.split('\n\n'), paragraphs = body.split('|')
    if (paragraphs.length !== source.length) throw Error('Paragraph count changed in ' + key)
    story[key+'.speaker'] = [who, title]
    story[key+'.body'] = [text, paragraphs.join('\n\n')]
    if (id.startsWith('ch3.radio.')) {
      story[key+'.transmission'] = [who+'：'+text, heading+' — '+paragraphs.join('\n\n')]
    }
    // Testimony keeps speakers in separate spans. Dossier fields are colored
    // independently of their values, which occupy sibling text nodes.
    if (id === 'ch3.testimony' || id === 'ch4.dossier') {
      source.forEach((original, n) => {
        const field = CH4_DOSSIER_FIELD_LABELS.find(name => original.startsWith(name+'：'))
        const translated = paragraphs[n], line = key+'.line.'+(n+1)
        story[line] = [original, translated]
        if (field) {
          const split = translated.indexOf(' — ')
          if (split < 1) throw Error('Missing field delimiter in ' + line)
          story[line+'.label'] = [field, translated.slice(0, split)]
          story[line+'.value'] = [original.slice(field.length), translated.slice(split)]
        }
      })
    }
  })
}

cards('ch1.opening', campaignCh1Opening, [
  ['The Port That Never Slept', 'East coast, 2029.|Zijin Harbor was once one of the busiest freight ports on this coast.|Every day, thousands of containers left here for ports all over the world. The clatter of cargo lifts, trucks coming and going, gantry cranes overhead. And the endless announcements over the port speakers. Just another day at Zijin.|Nobody imagined it could ever get this quiet.'],
  ['A Ship Gone Silent', 'Seven days ago, an ocean freighter came into Zijin Harbor after losing radio contact.|The crew ignored calls from the port authority. Several containers had incomplete shipping records.|At first, it looked like a routine medical emergency at sea.|The port authority sealed off the berth. A health inspection team boarded the ship.|Soon, the inspectors went silent too.'],
  ['The First Case', 'The first attack happened that night.|A dockworker was badly injured, yet he kept attacking. More incidents followed in warehouses, at checkpoints and in the transfer yards.|People developed high fevers. They became confused, then uncontrollably violent.|Nobody knew how the infection spread.|The first attempts at quarantine fell apart within hours.'],
  ['Emergency Lockdown', 'Officials put Zijin Harbor under emergency lockdown.|The military sealed every road into the port. Ships could neither enter nor leave. Thousands of workers and residents awaiting evacuation were moved into holding areas.|Automated security switched to emergency operations.|The port authority’s last bulletin said the robotic guards would keep order, protect evacuation routes and escort anyone left behind.|At least, that was what the bulletin said.'],
  ['Evacuation', 'As the infection spread, Zijin Harbor became a staging area for people fleeing the coast.|Crowds were directed to the berths to wait for ships the military and the port authority had promised.|At first, the lines kept moving.|Then came fresh attacks inside the port. Supply trucks blocked the roads. Some of the security equipment started acting up.|One by one, the evacuation teams lost contact.'],
  ['The Last Announcement', 'Three days ago, a blackout swept through Zijin Harbor.|Lights went out. Radios and automatic gates went dead. The people running the evacuation began looking for their own ways out.|Officials suspended the evacuation and told everyone still inside to wait for the next rescue team.|It never came.|The same announcement still plays over the port speakers.|“All evacuees, please proceed to Berth 7.”|“The last boat is about to depart.”'],
  ['Abandoned', 'Zijin Harbor has gone silent to the outside world.|Most ships have gone. Nobody knows what happened to the workers left behind.|Abandoned vehicles choke the roads. Luggage and tools litter the container yards. A few facilities still have power. Most of the harbor is pitch black.|Now and then you hear gunfire, machinery starting up, a distant cry you can’t quite make out.|Nobody knows how many survivors are left.'],
  ['Your Assignment', 'You’re an emergency maintenance technician at the port.|When the outbreak began, you joined the evacuation support team. Your job was to keep the power, communications and emergency equipment running.|During the last evacuation, you and a few coworkers headed for Berth 5 to fix a power fault.|An attack caught you on the way. Then the lights went out, and you lost your team.|You were hurt in the confusion. You blacked out.'],
  ['One Last Hope', 'You know there’s a harbor workboat at Berth 7.|If it’s still there, you might be able to take it out through the coastal channel, past the lockdown.|Between here and Berth 7 lie the container yards, Berth 6 and a sealed security corridor.|Most of the emergency equipment along the way is down.|Your chances of making it alone are slim.'],
  ['The Guards', 'You remember the last notice from the port authority.|Any automated security unit still in service will respond to calls on the harbor frequency and escort survivors to safety.|The guards used to patrol the docks, respond to threats and keep people out of dangerous areas.|They’re well equipped. They can pick out shapes in the dark and fight off the infected.|With even one guard on your side, you might get through Berth 5 alive.|You decide to call for help.'],
  ['Tonight', 'November 17, 2029.|23:47.|A storm is closing in on the coast.|Rain lashes the empty port. High above the yards, floodlights flicker in the distance.|You come to near the entrance to Berth 5.|Your gear is gone. The radio barely picks up a signal.|The security checkpoint ahead might still have something you can use.|Farther out, a guard seems to be making its usual rounds.'],
  ['Last Harbor', 'Find a weapon. Get emergency power back on.|Cross the dark container yards to Berth 6, then find a way into Berth 7.|If there are other survivors, you might find them.|If anyone’s still coming to help, you might reach them.|Whatever happens, you have to find that boat before dawn.|The wind off the sea is picking up.|The port speakers crackle to life again.|“This is Berth 7, Zijin Harbor…”|The signal cuts out.|LAST HARBOR|Departure'],
])
cards('ch1.arrival', campaignCh1Arrival, [
  ['You', '“Berth 5… I’m still alive.”'],
  ['You', '“Emergency power’s out. If I’m going to reach Berth 7, I need to get this place running again.”'],
  ['You', '“There’s the security booth. Find a weapon first. Then call the patrol.”'],
  ['Radio static · Berth 7', '“This is Berth 7… the last boat…”'],
  ['A voice cuts in', '“Don’t go… they’re… don’t trust the announcement!” [Signal lost]'],
])
cards('ch1.guard', campaignCh1Guard, [
  ['You', '“Berth 5 evacuation support here. I’ve lost contact with my team.”'],
  ['You', '“I need to get to the emergency switch room to restore power. Requesting a security escort.”'],
  ['Robotic guard', '“Request received.”'],
  ['Robotic guard', '“Verifying identity…”|The guard stops. Its head turns toward you, and a bar of light sweeps over your face.'],
  ['Robotic guard', '“Identity verification failed.”'],
  ['Robotic guard', '“No valid exemption found.”'],
  ['You', '“What? Wait, I work for port maintenance! You’re supposed to…”'],
  ['Robotic guard', '“Unauthorized life sign detected.”'],
  ['Robotic guard', '“Initiating clearance.”|The guard arms itself. Its sensor turns from white to red. A brief warning, then gunfire.'],
])
cards('ch2.opening', campaignCh2Opening, [
  ['Beyond the Gate', 'You’re through the maintenance gate at Berth 5.|The shots fade behind you. The guards that were meant to protect the survivors opened fire without a moment’s hesitation.|What did you do wrong?|You can still hear those words on the radio.|“Unauthorized life sign.”|All you wanted was to get out alive.'],
  ['No Answer', 'You try evacuation command again.|“Maintenance, Berth 5. Automated security just opened fire on me… Is anyone receiving this?”|A few bursts of static.|Seconds later, a recorded voice repeats the same message.|“Communications service is unavailable in this area.”|Then the signal dies.|Nobody is coming to escort you this time.'],
  ['Blackbox Yard', 'Ahead lies the container transfer yard between Berths 5 and 6.|Hundreds of containers tower over narrow lanes that disappear into the dark. Some lean at odd angles. Others stand half open. You barely recognize the routes you once knew by heart.|Emergency power doesn’t reach this far.|Every floodlight is out. Rain drums on steel and echoes down the lanes.|You switch on your flashlight and walk on.'],
  ['Behind the Steel', 'At first you think it’s the wind.|A slow scrape from behind a container just ahead.|Then, dragging footsteps.|You stop.|The sound falters too.|Your flashlight sweeps an empty lane. Rusted doors. Pools of rainwater.|Something is there. You know it.'],
  ['Left Behind', 'When the outbreak began, hundreds tried to cross this yard to Berth 6.|Some dropped their tools. Some hid between containers. Others tried the service lanes to get around the crush on the main road.|Then the evacuation stopped.|The shapes still moving here may have forgotten who they were.|Take care.|In a place like this, a gunshot can bring more trouble than it solves.'],
  ['A Place to Breathe', 'You remember a few emergency maintenance booths along the transfer lanes.|Workers could shelter there during equipment failures. Each had its own lights and a small supply locker.|If any survived, they might give you a moment to breathe.|You have no idea what condition they’re in.|Or what you’ll run into before you reach the next one.'],
  ['Berth 6', 'On the far side of the yard lies Berth 6.|It was the port’s main loading and maintenance area, with its own duty rooms and communications equipment.|Someone might still be alive there.|Someone might know why those guards turned on you.|Far ahead, a faint light glimmers in the dark.|You make for it.'],
  ['A Road Without Light', 'The rain comes down harder.|The lanes keep splitting between the containers. Your flashlight only reaches a few steps ahead.|Somewhere close, a heavy thud.|Then a quick, ragged gasp. Almost human.|Your grip tightens around the pistol.|Nobody is coming to save you out here.|The only way through is into the dark.|CHAPTER 02|Blackbox Yard · A Road Without Light'],
])
cards('ch3.opening', campaignCh3Opening, [
  ['Light Again', 'You’ve made it out of Blackbox Yard.|Behind you lies a maze of steel lanes, and the infected still wandering in the dark.|The floodlights at Berth 6 flicker in the downpour.|Somewhere, machinery hums.|At least there’s power here.|For the first time, you think you might actually make it out of Zijin Harbor alive.'],
  ['Voices', 'Voices break through the static.|“Area Six… perimeter check complete.”|“Confirm lockdown. Stay alert.”|That’s no automated announcement.|Those are people talking.|You stop to listen.|Maybe the evacuation teams are still here. Maybe they know what’s happening at Berth 7.'],
  ['The Cordon', 'Through the rain and mist, you make out figures beneath a distant light tower.|Matching protective suits. Helmets. Weapons in hand.|They’ve put up barricades across the nearby roads.|After the chaos at Berth 5, it looks like someone here is still keeping order.|You’re about to call out for help.|Then you remember the guard. You stop.'],
  ['Identity Check', '“Unidentified person at Berth 6.”|A loudspeaker booms in the distance.|“Stop where you are. Wait for identification.”|You raise your radio.|“Emergency maintenance! Berth 5 is gone. I need to get to Berth 7!”|A moment of silence.|The radio crackles.|Then you hear somebody mutter,|“He’s not on the list.”'],
  ['The Watchtower', 'You look up at the steel watchtower in the middle of the berth.|Rain streams down the frame.|High above, something glints.|You can’t tell what it is.|Then the cold voice comes again.|“Final warning. Do not advance.”|You instinctively look around for a place to hide.'],
  ['The Sealed Workshop', 'The workshop at Berth 6 is close.|You remember the maintenance crews used to stand watch there.|Anyone who survived might be hiding inside.|You try the old maintenance frequency.|This time, someone actually answers.|“…Who’s calling?”|The voice is weak but impossibly clear.|“Stay off the main road… They’re watching it.”'],
  ['The Last Technician', '“Who are you?”|You keep your voice low.|“Maintenance, Berth 6… Name’s Xu.”|“I’ve been trapped in here for days.”|A pause.|“If you can walk, come around behind the containers.”|“Watch out for the ones in uniform.”|“They’re not here to take us home.”'],
  ['Clearance Order', 'You look across at the workshop.|The snipers are still up there. Clearance troops patrol between the barricades.|You escaped the guards. You crossed a dark yard full of infected.|Now it’s people standing in your way.|You check your ammunition and tighten your grip.|First, find Xu.|Maybe he knows what happened to this port.|CHAPTER 03|Berth 6 · Clearance Order'],
])
cards('ch3.testimony', campaignCh3Testimony, [
  ['Still Alive', 'Xu —|“I thought I was the only one left alive at Berth 6.”|“You came from Five? Was that you who got the power back on?”|You —|“Yeah. A patrol robot nearly killed me.”|“What’s wrong with those things?”'],
  ['No Malfunction', 'Xu —|“At first, I figured they were broken too.”|“But I checked the maintenance terminal. Drives, weapons, target recognition. No faults on any of them.”|“They know what they’re doing.”'],
  ['A New List', 'Xu —|“We used to have a list of rescue personnel.”|“Maintenance crews, port staff, some of the evacuation teams. Security was supposed to protect all of us.”|“After lockdown, somebody rewrote that list remotely.”|“We sent our rescue codes… The robots fired anyway.”'],
  ['P-07', 'You —|“Who changed it? The port authority?”|Xu —|“I don’t know.”|“All I found in the system logs was a number.”|“P-07.”|“Then every related record was sealed. My clearance wouldn’t get me any further.”'],
  ['Sector 7 Control', 'Xu —|“There’s a separate lockdown control center just before Berth 7.”|“Gate permissions, unusual security orders, the PA system. Everything gets logged there.”|“If you want answers, that’s where you’ll find them.”|You —|“I was headed that way anyway. There should still be a workboat at Seven.”'],
  ['Don’t Trust the Announcement', 'Xu —|“You heard that announcement about the last boat too?”|“They’ve been playing it for days.”|“I haven’t seen one person come back from Seven.”|“Nobody knows if that boat is still taking survivors.”|“The boat might be real… Something about this just feels wrong.”'],
  ['The Pass', 'Xu —|“I still have an old maintenance supervisor’s pass.”|“It won’t get you far, but it’ll get you into the Sector 7 control corridor.”|“Getting the security gate open after that is up to you.”|“Here. Take it.”|You —|“What about you? Aren’t you coming?”|Xu —|“My leg’s still bad. I wouldn’t get far.”|“At least I can lock the door here. I’m safe for now.”|“If you do find a way out on that boat… come back and tell me somehow.”|“And remember that number.”|“P-07.”'],
])
cards('ch3.radio.warning', campaignCh3Radio.warning, [
  ['Clearance sniper', '“Subject still moving.”|“Final warning. Stop where you are.”'],
  ['You', '“Damn it… they’re actually shooting!”'],
])
cards('ch3.radio.blockade', campaignCh3Radio.blockade, [
  ['Clearance A', '“There’s still someone in the workshop.”'],
  ['Clearance B', '“It’s sealed. He doesn’t have a valid pass.”'],
  ['Clearance A', '“He’s maintenance. I doubt he’s infected.”'],
  ['Clearance B', '“Orders say check ID. Nobody said anything about infection.”|“Keep it sealed. Nobody leaves without approval.”'],
])
cards('ch3.radio.contact', campaignCh3Radio.contact, [
  ['Clearance team', '“Unregistered person spotted!”|“Drop your weapon! Stop right there!”'],
])
cards('ch3.radio.rescue', campaignCh3Radio.rescue, [
  ['Xu', '“Who’s out there?”'],
  ['You', '“Berth 5 maintenance! Was that you on the radio?”'],
  ['Xu', '“Yes, that was me!”|“They’ve been out there for days… I couldn’t get out.”'],
  ['You', '“It’s clear out here for now. Stay inside.”|“I need to know what’s happening at Berth 7.”'],
])
cards('ch3.radio.departure', campaignCh3Radio.departure, [
  ['Automated PA', '“Berth 6 remains under lockdown.”|“All unregistered personnel, stop moving immediately.”'],
  ['Clearance team', '“Unusual activity at the Berth 6 workshop.”|“Someone’s heading for the Sector 7 corridor. Confirmed.”|“Requesting tighter lockdown.”'],
  ['You', '“P-07…”|“Let’s see what you’re hiding.”'],
])
cards('ch4.opening', campaignCh4Opening, [
  ['Leaving Berth 6', 'You leave the workshop at Berth 6.|Xu stays behind, standing watch in that little room with its one good lock.|Before you left, he handed you a maintenance supervisor’s pass.|It might be your only way into Berth 7.|The last number he mentioned keeps turning over in your head.|P-07.'],
  ['More Than a Fault', 'At Berth 5 the guards opened fire on you.|At Berth 6 the clearance team tried to kill you too.|Different weapons, different assignments. Both marked you for clearance.|Xu said somebody had changed the security system’s list remotely.|If he’s right, those attacks might have been deliberate all along.|You need the records.'],
  ['Lockdown Sector 7', 'The passage from Berth 6 opens onto the Sector 7 control corridor.|It used to be a vital link between the freight docks and central security.|Tall fences line the road. Containers sit at odd angles along the verge.|An abandoned port vehicle blocks part of the way.|Industrial lights flicker in the distance.|There’s nobody on duty.'],
  ['Abandoned Lines', 'Spent casings, broken warning signs and discarded tools litter the ground.|Someone moved a few containers in a hurry, as if trying to block the road.|There are no guards.|Suddenly you realize how wrong that feels.|Where did all the people enforcing the lockdown go?'],
  ['Familiar Footsteps', 'A dull impact up ahead.|Dragging footsteps. Uneven, labored breathing.|You stop dead.|Your light sweeps the narrow gaps between containers.|A figure in port overalls shuffles out of the dark.|You know that strange, lurching gait.|Whatever was in Blackbox Yard has reached this place too.'],
  ['The Last Control Center', 'At the end of the road stands the last security gate before Berth 7.|A standalone terminal and a security server sit beside it.|Xu said the strange orders might still be on file there.|If you can get into the system, you might find out why the robots and clearance crews are hunting survivors.|First, you have to get through a corridor full of infected.'],
  ['The Last Boat', 'The loudspeakers crackle in the distance.|“This is Berth 7, Zijin Harbor…”|“All evacuees, please proceed to the designated boarding area…”|“The last boat is about to depart.”|You’ve heard those words more times than you can count.|The voice is still calm, clear, as if the evacuation had never stopped.|You remember Xu’s warning.|“Don’t trust that call for an escort.”'],
  ['Lockdown', 'Rain washes over the road beneath your feet.|Ahead, the infected move slowly between the containers.|Beyond them is Sector 7 Control.|On the other side lies the place you’ve spent the whole night trying to reach. Berth 7.|You don’t know if there’s still a boat that can take you out.|You don’t know if you can open that last gate.|But you’ve made it this far.|Find out what P-07 means.|Then get out alive.|CHAPTER 04|Lockdown · Sector 7 Control Center'],
])
cards('ch4.dossier', campaignCh4Dossier, [
  ['An Unpublished Order', 'DeepTide Technologies · Sector 7 Central Security Log|Credential — Temporary maintenance supervisor access|Verification — Passed|Xu’s pass gets you into the lockdown system.|The terminal holds a security order that never appeared in any port bulletin.|It outranks every emergency rescue directive at the harbor.'],
  ['The Harbor Clearance Protocol', 'Protocol ID — P-07|Protocol — Harbor Clearance|Status — ACTIVE|Summary|When authorities determine that order cannot be restored inside a lockdown zone, automated security shall suspend rescue operations and eliminate all living targets without an authorized exemption.|Infection status shall have no bearing on target selection.|Port staff, maintenance crews and survivors awaiting evacuation may all be designated for clearance.'],
  ['Who Gave the Order', 'Issuer — DeepTide Central Security Control|Digital signature — DEEPTIDE SECURITY · VERIFIED|Priority — Highest|All robotic guards and corporate clearance teams must use the same target list.|The evacuation announcement at Berth 7 must continue playing to direct all remaining personnel into designated areas under surveillance.|Now you understand.|The guards at Berth 5 were working perfectly.|The clearance team at Berth 6 knew exactly who you were.|They were following the same order.'],
  ['The Last Gate', 'Gate — LOCKED · Independent lockdown|Local access — Insufficient privileges|Override check — 60 seconds|Xu’s pass lets you read the logs. It won’t open the security gate at Berth 7.|There’s a maintenance override. Verification takes a minute. Central security will be notified of the intrusion immediately.|You look back down the long corridor.|The moment you start, they’ll come to stop you.|Berth 7 is just beyond that gate.|Start override · Enter'],
])
cards('ch5.opening', campaignCh5Opening, [
  ['The Last Gate', 'The heavy security gate rises slowly behind you.|You’ve crossed Sector 7 Control. At last, you’re on Berth 7.|Gunshots still echo behind you. The clearance teams are still on the radio.|You barely hear them now.|From waking up at Berth 5, through Blackbox Yard, past Berth 6 and the control center… You’ve lost track of how far you’ve walked.|The last gate is behind you.'],
  ['Berth 7', 'Rain still blankets the port.|Gantry cranes loom in the dark. Abandoned trucks and containers line the roads.|Out on the water, a few channel lights blink on and off.|This used to be one of the busiest docks in Zijin Harbor.|Now there’s no sound of work anywhere on the wharf.|You look down the road.|And there, in the darkness at the end of the berth, you see a boat.'],
  ['Still Here', 'A harbor workboat.|Rain sheets down its hull. The deck lights are out. But it’s still tied up in its usual place.|You know this boat.|Before the evacuation, you helped service its electrical and fuel systems.|If the engine runs, it could take you out through the coastal channel.|You’ve found what you came for.|Then you see the problem.'],
  ['No Start', 'The engine controls are locked.|There’s no pressure in the fuel line. The warehouse controls are offline.|No fuel. No power. No clearance.|You can see the boat, but you can’t take it anywhere.|You turn toward the middle of the port.|There’s still an emergency switchboard there.|If it’s intact, you might be able to get the power back on at Berth 7.|This is the work you know best.|It’s the last thing left to try.'],
  ['The Silent Warehouse', 'The warehouse doors are shut tight.|You remember the maintenance procedures. The controls for fuel transfer and the workboat lock are inside.|The warehouse has its own safety interlock.|Even after power comes back, you’ll have to wait for a self-test before the doors open.|You don’t know if the equipment still works.|Or whether the clearance team got to the controls first.|If they’re intact, you have a chance.'],
  ['No Rescue', 'A familiar voice carries across the docks.|“This is Berth 7, Zijin Harbor…”|“All evacuees, please proceed to the designated boarding area…”|“The last boat is about to depart…”|You stop.|You’ve heard those words all night.|Now you know why.|The announcement was never meant to get survivors out.|It herded the living to a place where the clearance system could find them.|Nobody was ever coming for you.'],
  ['Closing In', 'Machinery whirs to life in the distance.|Then a rush of footsteps, frantic radio chatter and a few cries you can’t place.|The infected still roam the port.|The clearance teams are still hunting you.|The guards that once kept order are still carrying out DeepTide’s command.|You look at the emergency switchboard ahead.|Restore power and the harbor systems will come back online.|They may give away your position too.|You have no choice left.'],
  ['Departure Tonight', 'Wind off the sea drives the rain hard against the wharf.|The workboat sits quietly in the distance.|Just a few more controls.|Just enough fuel to turn the engine over.|You’ve stopped waiting for rescue. You’ve stopped believing the announcements.|You’ll have to get yourself out.|You check your ammunition and steady your grip.|Then you start toward the emergency switchboard at the center of the port.|Tonight, you’re leaving.|CHAPTER 05|Berth 7 · Departure Tonight'],
])
cards('ch5.power', campaignCh5Power, [
  ['Power Restored', 'Harbor emergency power|Supply — ONLINE|Warehouse interlock — Initializing|You close the emergency breaker.|A brief electric buzz. Then the high lights come on, one by one.|Across the yard, light spills from the warehouse.|Part of Berth 7 has power again.|The warehouse doors stay shut.'],
  ['Sixty Seconds', 'Interlock — Self-test in progress|Estimated time to unlock — 60 seconds|The doors will open automatically once the interlock passes its self-test.|There’s no way to skip it.|The restored grid is already reconnecting to the port security network.|The clearance units still running P-07 have probably noticed.|You check your gear and watch the warehouse.|Hold out for one minute and you’re in.|Continue · Enter'],
])
cards('ch5.control', campaignCh5Control, [
  ['The Last Controls', 'Berth 7 · Workboat control|Credential — Temporary maintenance supervisor access|Verification — Passed|You’re inside the warehouse.|The terminal still works. The screen shows the status of the boat and fuel system.|You use Xu’s pass to release the lock on the workboat.|A heavy mechanical clunk echoes across the docks.|The last interlock is off.'],
  ['Low Fuel', 'Workboat — Standing by|Fuel — Awaiting transfer|Estimated transfer time — 120 seconds|There isn’t enough fuel in the tank.|Go to the wharf and open the valve by hand to pump the warehouse reserves into the boat.|The transfer should take two minutes.|You can’t leave until it’s finished.|You look outside. Gunfire still flashes across the yard.|You’re so close.|You just need a little more time.|Go to the fuel valve · Enter'],
])
cards('ch5.fault', campaignCh5Fault, [
  ['Transfer Interrupted', 'Fuel transfer system|Progress — 73%|Line — PRESSURE FAILURE|Transfer — PAUSED|The pump lets out a piercing screech.|The motor winds down.|The control system has detected a pressure fault and shut down the line.|Fuel transfer has stopped.|One step from leaving. Why now?'],
  ['Emergency Repair', 'Fault — Backup cabinet by the entrance to Berth 7|Repair — Restore bypass power|Progress saved — 73%|The terminal traces the fault to a remote electrical interlock.|The cabinet is in the corner on your right as you enter Berth 7, away from the guard booth.|Leave the valve, cross the docks through the fighting and restore bypass power there.|At least the fuel already in the tank is safe.|Fix the fault and the transfer can resume from 73%.|Go to the repair cabinet · Enter'],
])
