import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commonsTitle,commonsInfo} from '../server/commons.ts';
const signal=new AbortController().signal;
const data={query:{pages:[{title:'File:Example.webm',imageinfo:[{url:'https://upload.wikimedia.org/wikipedia/commons/a/ab/Example.webm',mime:'video/webm',mediatype:'VIDEO',size:123,extmetadata:{LicenseShortName:{value:'CC BY-SA 4.0'}}}]}]}};
const mock=(value:unknown):typeof fetch=>async()=>new Response(JSON.stringify(value),{status:200});
test('Commons validates file links and disallows arbitrary hosts and multiple titles',()=>{
  assert.equal(commonsTitle('https://commons.wikimedia.org/wiki/File:Example.webm'),'File:Example.webm');
  for(const url of ['https://evil.example/wiki/File:X.mp4','https://commons.wikimedia.org.evil.example/wiki/File:X.mp4','https://commons.wikimedia.org/wiki/File:A%7CB','https://commons.wikimedia.org/wiki/Category:Videos','http://commons.wikimedia.org/wiki/File:A.mp4'])assert.equal(commonsTitle(url),null);
});
test('Commons resolves media and exposes license/source without external redirects',async()=>{
 const result=await commonsInfo('File:Example.webm',signal,mock(data));assert.equal(result.license,'CC BY-SA 4.0');assert.equal(result.size,123);
 const bad=structuredClone(data);bad.query.pages[0].imageinfo[0].url='https://127.0.0.1/private';await assert.rejects(commonsInfo('File:X',signal,mock(bad)),{code:'COMMONS_URL'});
 const unknown=structuredClone(data);unknown.query.pages[0].imageinfo[0].extmetadata.LicenseShortName.value='Unknown';await assert.rejects(commonsInfo('File:X',signal,mock(unknown)),{code:'COMMONS_LICENSE'});
});
