"use strict";
/* The warning limits, all in one place. Change a figure here and nothing else needs touching.
   Source: "GazSafe Forms: fail and danger limits", checked 7 December 2026.
   Levels: ID, AR, CHECK, ADMIN, and UNSAFE (answered "not safe", so ask ID or AR).
   The app only suggests. It never changes an answer or issues a notice by itself. */
const LIMITS={
  ratio:[ /* [appliance words, warn above] - first match wins */
    [/hob/i,null],[/flueless.*(heater|fire|dryer)|(heater|fire|dryer).*flueless/i,0.001],[/water heater|multipoint/i,0.020],
    [/cooker|oven|range|warm air|back boiler(?!.*fire)/i,0.008],[/dryer|circulator|grill/i,0.010],[/fire|space heater/i,0.020],[/boiler|combi/i,0.004]],
  newBoilerCO:350,
  tightness:[ /* [installation volume up to m3, natural gas max drop mbar, LPG max drop mbar] IGEM/UP/1B Ed 4 */
    [0.0025,8,2],[0.005,8,1],[0.010,4,0.5],[0.015,2.5,0],[0.035,1,0]],
  ngInlet:[19,23],lpgOperating:[32,42],lpgLockUp:50,
  kitchenCO2:{ar:2800,id:5000},roomCO:10,purgeO2:4
};

function findWarnings(file,vals,finish){
  const out=[],v=vals||{};
  const s=n=>String(v[n]===undefined||v[n]===true?'':v[n]).trim();
  const on=n=>!!v[n];
  const isNo=n=>/^(n|no)$/i.test(s(n)),isYes=n=>/^(y|yes)$/i.test(s(n)),bad=n=>isNo(n)||/^(f|fail|failed)$/i.test(s(n));
  const num=n=>{const m=/^-?(\d+\.?\d*|\.\d+)/.exec(s(n).replace(/,/g,''));return m?parseFloat(m[0]):null;};
  let ctx={};
  const add=(level,field,msg,extra)=>out.push({key:field+'|'+level,level,field,msg,loc:ctx.loc||'',app:ctx.app||'',row:ctx.row||'',safeField:ctx.safeField||null,...extra});
  const when=(cond,level,field,msg,extra)=>{if(cond)add(level,field,msg,extra);};
  const row=(label,loc,appl,safeField,fn)=>{ctx={row:label,loc,app:appl.filter(Boolean).join(' '),safeField};const from=out.length;fn();
    if(safeField&&isYes(safeField)&&out.slice(from).some(w=>w.level==='ID'||w.level==='AR'))add('ADMIN',safeField,'Marked safe to use, but this appliance has an ID or AR warning.');
    ctx={};};
  const unsafe=field=>when(isNo(field),'UNSAFE',field,'Answered "not safe to use". Is it Immediately Dangerous or At Risk?');
  const ratio=(type,rField,coField,co2Field,label)=>{
    const co=num(coField),co2=num(co2Field),typed=num(rField),worked=co!==null&&co2?co/(co2*10000):null;
    when(typed!==null&&worked!==null&&Math.abs(typed-worked)>0.0006,'ADMIN',rField,label+' ratio typed as '+typed+', but CO and CO2 work out at '+(worked||0).toFixed(4)+'.');
    const r=typed!==null?typed:worked,at=typed!==null?rField:coField;if(r===null)return;
    const hit=LIMITS.ratio.find(x=>x[0].test(type));
    if(hit&&hit[1]===null)return;
    const limit=hit?hit[1]:0.004;
    if(r>limit+1e-9)add('CHECK',at,label+' combustion ratio '+r.toFixed(4)+' is above '+limit+'.'+(hit?'':' Appliance type not recognised: compare with the maker\'s figure.')+(limit===0.004&&r<=0.008?' (A boiler with no air/gas ratio valve is allowed up to 0.008.)':'')+' Put right and retest. If it cannot be: ID if flueless, AR if flued.');
  };
  const tight=(field,volField,lpg)=>{
    const drop=num(field),vol=num(volField);if(drop===null||vol===null)return;
    const t=LIMITS.tightness.find(x=>vol<=x[0]);if(!t){add('CHECK',field,'Volume is above the domestic table: use IGEM/UP/1 or 1A.');return;}
    const max=lpg?t[2]:t[1];
    when(drop>max,'ID',field,'Pressure drop '+drop+' mbar is more than the '+max+' mbar allowed for this volume.',{fault:'Tightness test failed'});
  };
  const outside=(field,range,what)=>{const x=num(field);when(x!==null&&(x<range[0]||x>range[1]),'CHECK',field,what+' '+x+' mbar is outside '+range[0]+' to '+range[1]+' mbar.');};
  const wet=(loc,flue,field)=>when(/bath|shower|wet ?room|en.?suite/i.test(s(loc))&&/^(of|fl|open.*|flueless)$/i.test(s(flue)),'ID',field,'Open flued or flueless appliance in a room with a bath or shower.',{fault:'Open flued or flueless appliance in a bathroom'});
  const defects=(defect,done)=>when(s(defect)&&!/^(none|no|n\/a|nil|-)$/i.test(s(defect))&&!done.some(s),'ADMIN',defect,'A defect is written with no category, action or notice recorded.');
  const p3=n=>'l.'+String(n).padStart(3,'0');

  if(file==='Gas-Safety-Record-Template.pdf'){
    for(let i=1;i<=6;i++){const P='a'+i+'.';
      row('Appliance '+i,s(P+'location'),[s(P+'type'),s(P+'make'),s(P+'model')],P+'safe',()=>{
        ratio(s(P+'type'),P+'hi_ratio',P+'hi_co',P+'hi_co2','High rate');ratio(s(P+'type'),P+'lo_ratio',P+'lo_co',P+'lo_co2','Low rate');
        when(bad(P+'devices'),'ID',P+'devices','Safety device failed.',{fault:'Safety device not working correctly'});
        when(bad(P+'vent'),'AR',P+'vent','Ventilation failed.',{fault:'Inadequate ventilation'});
        when(bad(P+'flue_visual'),'CHECK',P+'flue_visual','Flue or termination failed the visual check.',{fault:'Flue or termination unsatisfactory'});
        when(bad(P+'flue_test'),'ID',P+'flue_test','Flue performance test failed (spillage).',{fault:'Flue spillage'});
        when(isNo(P+'inspected'),'ADMIN',P+'inspected','Appliance not inspected: record why.');
        wet(P+'location',P+'flue_type',P+'flue_type');unsafe(P+'safe');defects(P+'defects',[P+'remedial',P+'notice']);
      });}
    if(finish){
      when(!on('chk.tight'),'CHECK','chk.tight','Tightness test is not ticked as satisfactory. A failed test is ID.',{fault:'Tightness test failed'});
      when(!on('chk.ecv'),'CHECK','chk.ecv','Emergency control is not ticked as accessible (AR, or ID in an emergency).',{fault:'Emergency control not accessible'});
      when(!on('chk.pipe'),'CHECK','chk.pipe','Visible pipework is not ticked as satisfactory.');
      when(!on('chk.bond'),'CHECK','chk.bond','Bonding is not ticked: advise in writing. It is not by itself ID or AR.');
      when(!on('chk.co_fitted'),'ADMIN','chk.co_fitted','CO alarm not ticked. A rented home with a fixed gas appliance (other than a cooker) needs one.');
    }
    const d=parseD(s('rec.date')),n=parseD(s('rec.due'));
    when(d&&n&&n>addMonths(d,12),'ADMIN','rec.due','Next inspection is more than 12 months after this one.');
  }

  if(file==='Gas-Service-Record-Template.pdf'){
    row('Appliance',s('s.005'),[s('s.002'),s('s.003'),s('s.004')],'s.022',()=>{
      ratio(s('s.002'),'s.007','s.008','s.009','High rate');ratio(s('s.002'),'s.010','s.011','s.012','Low rate');
      when(isNo('s.013'),'CHECK','s.013','Appliance does not work correctly.');when(isNo('s.014'),'CHECK','s.014','Does not meet current safety standards.');
      when(bad('s.024'),'CHECK','s.024','Flue is not safe: ID or AR depending on the fault.',{fault:'Flue not safe'});
      when(bad('s.025'),'AR','s.025','Ventilation is not safe.',{fault:'Inadequate ventilation'});
      when(isNo('s.027'),'CHECK','s.027','Burner pressure or gas rate is not correct.');
      when(/^fail/i.test(s('s.028')),'ID','s.028','Tightness test failed.',{fault:'Tightness test failed'});
      when(isNo('s.021'),'ADMIN','s.021','No CO alarm fitted.');unsafe('s.022');
    });
  }

  if(file==='Gas-Commissioning-Installation-Record.pdf'){
    const lpg=on('c_31');
    row('Appliance',s('f_27'),[s('f_23'),s('f_24'),s('f_25')],on('c_129')?'c_129':null,()=>{
      ratio(s('f_23'),'f_47','f_43','f_45','High');ratio(s('f_23'),'f_48','f_44','f_46','Low');
      ['f_43','f_44'].forEach(n=>when(/boiler|combi/i.test(s('f_23'))&&num(n)>LIMITS.newBoilerCO,'CHECK',n,'CO '+num(n)+' ppm is above '+LIMITS.newBoilerCO+' for a new condensing boiler. Do not commission.'));
      outside('f_32',lpg?LIMITS.lpgOperating:LIMITS.ngInlet,'Inlet pressure');tight('f_36','f_35',lpg);
      when(on('c_38'),'ID','c_38','Tightness test not satisfactory.',{fault:'Tightness test failed'});
      when(on('c_41'),'CHECK','c_41','Installation not purged of air.');when(on('c_54'),'CHECK','c_54','Combustion readings not within limits. Do not commission.');
      when(on('c_78'),'ID','c_78','Safety devices not operating correctly.',{fault:'Safety device not working correctly'});
      when(on('c_69'),'AR','c_69','Ventilation not satisfactory.',{fault:'Inadequate ventilation'});
      when(on('c_75'),'ID','c_75','Flue integrity or spillage test failed.',{fault:'Flue spillage'});
      when(on('c_99'),'AR','c_99','Pressure relief or expansion not satisfactory.',{fault:'Pressure relief or expansion fault'});
      [['c_57','Not installed to the maker\'s instructions.'],['c_60','Emergency control not accessible.'],['c_63','Gas pipework not sound and supported.'],['c_66','Bonding not checked.'],['c_72','Flue or termination not satisfactory.'],['c_81','Controls not operating correctly.'],['c_84','Does not conform to current standards.']].forEach(([n,m])=>when(on(n),'CHECK',n,m));
      when(on('c_129'),'UNSAFE','c_129','Answered "not safe to use". Is it Immediately Dangerous or At Risk?');
    });
    when(finish&&on('c_134')&&!s('f_131'),'ADMIN','f_131','Building Regulations notification number is empty on a new installation.');
  }

  if(file==='LPG-Safety-Record-Template.pdf'){
    for(let i=0;i<6;i++){const b=3+24*i,f=o=>p3(b+o);
      row('Appliance '+(i+1),s(f(0)),[s(f(1)),s(f(2)),s(f(3))],f(20),()=>{
        ratio(s(f(1)),f(9),f(10),f(11),'High rate');ratio(s(f(1)),f(12),f(13),f(14),'Low rate');
        when(bad(f(15)),'ID',f(15),'Safety device failed.',{fault:'Safety device not working correctly'});
        when(bad(f(16)),'AR',f(16),'Ventilation failed.',{fault:'Inadequate ventilation'});
        when(bad(f(17)),'CHECK',f(17),'Flue or termination failed the visual check.',{fault:'Flue or termination unsatisfactory'});
        when(bad(f(18)),'ID',f(18),'Flue performance test failed (spillage).',{fault:'Flue spillage'});
        when(isNo(f(6)),'ADMIN',f(6),'Appliance not inspected: record why.');
        when(isNo(f(22))||isNo(f(23)),'ADMIN',isNo(f(22))?f(22):f(23),'CO alarm out of date or failed its test.');
        when(/basement|cellar/i.test(s(f(0))),'AR',f(0),'LPG appliance with a pilot or ignition must not be in a room below ground.',{fault:'LPG appliance below ground level'});
        wet(f(0),f(4),f(4));unsafe(f(20));
      });}
    when(bad('l.002'),'AR','l.002','Cylinder or connection hoses not satisfactory.',{fault:'Hoses worn or insecure'});
    when(bad('l.174'),'ID','l.174','Gas tightness not satisfactory.',{fault:'Tightness test failed'});
    outside('l.165',LIMITS.lpgOperating,'Regulator operating pressure');
    when(num('l.166')>LIMITS.lpgLockUp,'CHECK','l.166','Lock-up pressure '+num('l.166')+' mbar is above '+LIMITS.lpgLockUp+' mbar.');
    when(finish&&!on('l.168'),'AR','l.168','Emergency control not ticked as accessible and working (ID in an emergency).',{fault:'Emergency control not accessible'});
    when(finish&&!on('l.167'),'CHECK','l.167','Visible pipework is not ticked as satisfactory.');
  }

  if(file==='Commercial-Catering-Inspection-Record.pdf'){
    ctx={row:'Kitchen'};
    when(on('c_24'),'CHECK','c_24','Emergency control not accessible (AR, or ID in an emergency).',{fault:'Emergency control not accessible'});
    when(on('c_35'),'CHECK','c_35','Evidence of pipework corrosion.');when(on('c_48'),'CHECK','c_48','Tightness not tested.');
    [['c_52','Fixed ventilation or air supply not satisfactory.'],['c_58','Make-up air not adequate for the extract.'],['c_61','Extraction not operating.'],['c_74','Extract flow rate not adequate.'],['c_86','Risk assessment outcome not satisfactory.']].forEach(([n,m])=>when(on(n),'AR',n,m,{fault:m.replace(/\.$/,'')}));
    when(on('c_67'),'CHECK','c_67','Flue or extract termination not satisfactory.');when(on('c_69'),'CHECK','c_69','Signs of heat or combustion products in the room (likely AR).');
    when(on('c_77'),'AR','c_77','No gas interlock fitted (where there is mechanical extract).',{fault:'No gas interlock fitted'});
    when(on('c_80'),'AR','c_80','Interlock not operating correctly.',{fault:'Gas interlock not working'});
    when(on('c_82'),'AR','c_82','Manual override or bypass fitted.',{fault:'Interlock override or bypass fitted'});
    when(on('c_92'),'CHECK','c_92','Kitchen atmosphere not satisfactory.');
    const rs=['f_87','f_88','f_89'].map(num),avgF=num('f_90')!==null?'f_90':'f_89';
    const avg=num('f_90')!==null?num('f_90'):rs.every(x=>x!==null)?Math.round((rs[0]+rs[1]+rs[2])/3):null;
    if(avg!==null&&avg>LIMITS.kitchenCO2.id)add('ID',avgF,'Average CO2 '+avg+' ppm is above '+LIMITS.kitchenCO2.id+'. Make safe immediately.',{fault:'Kitchen CO2 '+avg+' ppm'});
    else if(avg!==null&&avg>=LIMITS.kitchenCO2.ar)add('AR',avgF,'Average CO2 '+avg+' ppm is '+LIMITS.kitchenCO2.ar+' or more. Act straight away.',{fault:'Kitchen CO2 '+avg+' ppm'});
    for(let i=0;i<10;i++){const b=122+16*i,f=o=>'f_'+(b+o);
      row('Appliance '+(i+1),'Kitchen',[s(f(0)),s(f(1))],f(14),()=>{
        when(isNo(f(2)),'AR',f(2),'No flame supervision device.',{fault:'No flame supervision device'});
        when(bad(f(6)),'AR',f(6),'Flue or ventilation not satisfactory.',{fault:'Flue or ventilation fault'});
        when(bad(f(7)),'ID',f(7),'Safety devices not working.',{fault:'Safety device not working correctly'});
        when(bad(f(12)),'ID',f(12),'Gas tightness failed.',{fault:'Gas leak at appliance'});unsafe(f(14));
      });}
    for(let i=0;i<8;i++){const b=282+6*i;ctx={row:'Defect '+(i+1)};defects('f_'+b,['f_'+(b+1),'f_'+(b+3),'f_'+(b+4)]);}
  }

  if(file==='Mobile-Catering-Vehicle-Trailer-Safety-Record.pdf'){
    ctx={row:'Unit'};
    [['c_27','Cylinders not in a separate external compartment.'],['c_30','Cylinder compartment not fire resistant.'],['c_33','Cylinder compartment not vented outside.'],['c_39','Cylinders not upright and secured.'],['c_42','Cylinders inside the unit.'],['c_56','Hoses out of date or damaged.'],['c_59','Hose connections not secure.'],['c_73','Permanent ventilation not satisfactory.'],['c_76','Extraction not working.'],['c_79','Burners without flame failure devices.']].forEach(([n,m])=>when(on(n),'AR',n,m,{fault:m.replace(/\.$/,'')}));
    when(on('c_53'),'CHECK','c_53','No over-pressure shut-off (OPSO) fitted: trade guidance requires it.');
    when(num('f_48')>=4&&on('c_53'),'AR','f_48','Four or more cylinders connected without OPSO.',{fault:'Multiple cylinders without OPSO'});
    when(on('c_68'),'ID','c_68','Tightness test not satisfactory.',{fault:'Tightness test failed'});
    when(num('f_71')>0,'ID','f_71','Pressure drop of '+num('f_71')+' mbar on a mobile unit.',{fault:'Tightness test failed'});
    for(let i=0;i<5;i++){const b=99+12*i,f=o=>'f_'+(b+o);
      row('Appliance '+(i+1),s(f(0)),[s(f(1)),s(f(2))],f(11),()=>{
        when(isNo(f(3)),'AR',f(3),'No flame supervision device.',{fault:'No flame supervision device'});
        when(bad(f(6)),'AR',f(6),'Flue or ventilation not satisfactory.',{fault:'Flue or ventilation fault'});unsafe(f(11));
      });}
  }

  if(file==='ND-Gas-Testing-Purging-Template.pdf'){
    const a=num('t.027'),c=num('t.024');
    const strength=a!==null&&c!==null&&a>c;
    when(strength,'CHECK','t.027','Actual strength test drop is more than the calculated permitted drop: this is a Fail.');
    when(strength&&on('t.029'),'ADMIN','t.029','Pass is ticked, but the figures say fail.');
    when(on('t.030'),'CHECK','t.030','Strength test recorded as failed.');
    const limit=num('t.060'),actual=num('t.069')!==null?'t.069':'t.070';
    const leak=limit!==null&&num(actual)!==null&&num(actual)>limit;
    when(leak,'ID',actual,'Actual figure '+num(actual)+' is above the permitted '+limit+'.',{fault:'Tightness test failed'});
    when(on('t.074'),'ID','t.074','Tightness test recorded as failed.',{fault:'Tightness test failed'});
    when((leak||on('t.074'))&&on('t.073'),'ADMIN','t.073','Pass is ticked, but there is a failure above.');
    when(on('t.042'),'CHECK','t.042','Purge recorded as failed.');
    when(num('t.038')>LIMITS.purgeO2&&num('t.038')<=21,'CHECK','t.038','If this is an oxygen reading after an air-to-gas purge, above '+LIMITS.purgeO2+'% means the purge is not complete.');
    when(on('t.004'),'CHECK','t.004','No risk assessment: do this before purging.');
    when(on('t.065')&&on('t.072'),'CHECK','t.072','Poorly ventilated areas have not been checked.');
  }

  if(file==='Non-Domestic-Plant-Commissioning-Servicing-Record.pdf'){
    for(let i=0;i<3;i++){const f=base=>'f_'+(base+i);
      row('Appliance '+(i+1),s(f(28)),[s(f(31)),s(f(34)),s(f(37))],f(136),()=>{
        [[88,'ID','Flame failure device not operating.'],[91,'ID','High limit stat not operating.'],[94,'ID','Air pressure proving not operating.'],[103,'ID','Gas booster protection not operating.'],[112,'ID','Flue spillage test failed.'],[124,'ID','Tightness test failed.'],
         [100,'AR','Fan or plant room interlock not operating.'],[106,'AR','Ventilation not satisfactory.'],[109,'AR','Flue integrity not satisfactory.'],
         [97,'CHECK','Gas valve proving or leak test failed.'],[121,'CHECK','Pipework visual inspection failed.'],[127,'CHECK','Emergency isolation not accessible.']].forEach(([b,level,m])=>when(bad(f(b)),level,f(b),m,{fault:m.replace(/\.$/,'')}));
        unsafe(f(136));
      });}
  }

  if(file==='Fumes-CO-Investigation-Report.pdf'){
    ctx={row:'Visit'};
    when(on('c_33'),'CHECK','c_33','Occupants report symptoms: advise immediate medical attention.');
    for(let i=0;i<6;i++){const n='f_'+(54+3*i);when(num(n)>=LIMITS.roomCO,'CHECK',n,'Room CO '+num(n)+' ppm. With confirmed fumes re-entry, '+LIMITS.roomCO+' ppm or more is ID.',{loc:s('f_'+(53+3*i)),fault:'Room CO '+num(n)+' ppm'});}
    when(on('c_110'),'CHECK','c_110','Heat or sooting found.');when(on('c_114'),'CHECK','c_114','Source not identified: consider a specialist (CMDDA1).');
    when(on('tt_no'),'ID','tt_no','Tightness test not satisfactory.',{fault:'Tightness test failed'});
    when(on('c_222')&&on('c_114'),'ADMIN','c_222','"Safe to use again" is Yes while the source is not identified.');
    for(let i=0;i<6;i++){const b=139+13*i,f=o=>'f_'+(b+o);
      row('Appliance '+(i+1),s(f(0)),[s(f(1)),s(f(2))],f(12),()=>{
        when(isYes(f(4)),'ID',f(4),'Evidence of spillage or leakage (ID unless corrected).',{fault:'Spillage or leakage of fumes'});
        when(bad(f(5)),'ID',f(5),'Flue flow test failed.',{fault:'Flue spillage'});
        when(bad(f(8)),'AR',f(8),'Ventilation not satisfactory.',{fault:'Inadequate ventilation'});
        when(bad(f(9)),'ID',f(9),'Safety devices not working.',{fault:'Safety device not working correctly'});unsafe(f(12));
      });}
  }

  if(file==='Warning-Notice-Template.pdf'){
    for(let i=1;i<=6;i++){ctx={row:'Item '+i};when(s('u'+i+'_3')&&!/^(id|ar)$/i.test(s('u'+i+'_4')),'ADMIN','u'+i+'_4','Fault listed without ID or AR.');}
    ctx={row:'Notice'};
    when(on('c_7'),'CHECK','c_7','User refused. For ID, turn it off if you can and call the Gas Emergency Service on 0800 111 999 (natural gas) or the LPG supplier. Record the reference and time.',{noNotice:true});
    if(finish){
      when(!on('c_1')&&!on('c_2'),'ADMIN','c_1','Neither ID nor AR is ticked.');
      when(![5,6,7,8,9,10].some(n=>on('c_'+n)),'ADMIN','c_5','No action taken is ticked.');
      when(on('c_1')&&!on('c_11')&&!on('c_13'),'ADMIN','c_11','Decide on RIDDOR 11(2). If reportable, report online within 14 days.');
      when(!s('sig_received')&&!on('c_15'),'ADMIN','sig_received','No customer signature, and "refused / not present" is not ticked.');
    }
  }
  const rank={ID:0,AR:1,UNSAFE:2,CHECK:3,ADMIN:4};
  return out.sort((a,b)=>rank[a.level]-rank[b.level]);
}
if(typeof module!=='undefined')module.exports={findWarnings,LIMITS};
