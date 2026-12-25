// One-time interactive bootstrap for the first system administrator.
const readline=require('node:readline');
const db=require('./config/db');
const {hash}=require('./config/auth');

function ask(question){
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});
  return new Promise(resolve=>rl.question(question,value=>{rl.close();resolve(value.trim())}));
}
function hidden(question){
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('Run this command in the VS Code terminal so the password can be hidden.');
  return new Promise((resolve,reject)=>{
    const input=process.stdin;
    let value='';
    process.stdout.write(question);
    input.setRawMode(true);input.resume();input.setEncoding('utf8');
    const done=(err,result)=>{
      input.removeListener('data',onData);input.setRawMode(false);input.pause();
      process.stdout.write('\n');
      if(err)reject(err);else resolve(result);
    };
    const onData=key=>{
      if(key==='\u0003')return done(Error('Cancelled.'));
      if(key==='\r'||key==='\n')return done(null,value);
      if(key==='\u007f'||key==='\b'){value=value.slice(0,-1);return}
      if(key.length===1&&key>=' ')value+=key;
    };
    input.on('data',onData);
  });
}
(async()=>{
  try{
    await db.init();
    const [[{n}]]=await db.execute("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.role_id=u.role_id WHERE r.role_name='admin'");
    if(Number(n)>0)throw Error('An administrator already exists. Sign in with an existing admin account.');
    const fullName=await ask('Administrator full name: ');
    const email=(await ask('Administrator email: ')).toLowerCase();
    if(!fullName||fullName.length>100)throw Error('Enter a name between 1 and 100 characters.');
    if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>190)throw Error('Enter a valid email address.');
    const password=await hidden('New password (minimum 12 characters): ');
    if(password.length<12||password.length>128)throw Error('Use a password between 12 and 128 characters.');
    const confirm=await hidden('Confirm password: ');
    if(password!==confirm)throw Error('Passwords do not match.');
    const [[role]]=await db.execute("SELECT role_id FROM roles WHERE role_name='admin'");
    if(!role)throw Error('The admin role is missing. Check that database setup completed.');
    const [[existing]]=await db.execute('SELECT user_id FROM users WHERE email=?',[email]);
    if(existing)throw Error('That email is already registered. Use a different email.');
    await db.execute('INSERT INTO users(full_name,email,password_hash,role_id) VALUES(?,?,?,?)',
      [fullName,email,await hash(password),role.role_id]);
    console.log('First administrator created. Start the application and sign in with this email.');
  }catch(error){console.error(error.message);process.exitCode=1}
  finally{await db.end()}
})();
