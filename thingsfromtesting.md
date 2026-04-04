On load of the app the hot this week page shows unable to load stories jwt validation failed, if I hit retry button the stories load fine.

Make the like button more obvious that anon users can't like stories and they need to sign up.  

If I click onto a episode and go into the now playing screen, if I hit the back button the bottom navbar disappears and only the "now playing" overlay at the bottom of the screen is there      

Hitting the lay icon on the now playing bottom overlay does not start audio and takes you to screen instead, I want this to start playing the audio and let them keep browsing.

If I hit the skip 15 seconds button, the like playing icon for time like the timeline icon, the dot goes back to zero before flickering to 15 seconds after I click button.

If I play an episode, lots of things are wrong with like the audio state. If I hit play and go to navbar the overlay on bottom doesnt show its playing, if I go make to now playing it says its not playing and if I hit button another audio session starts, similar problems when hitting next episode or previous episode.

I'm not sure if they "plays" for an episode is working right, I've played a few epsiodes and the counter isn't increasing. might be because I was anaon user but I want that to count.

When creating a new account, I didn't get an email, when I hit resend code I get an error.      
profile service resendSIgnupCode.captcha.verify.request.failure
Object
context
:
"account-auth"
event
:
"auth.request.failure"
level
:
"error"
metadata
:
{mode: 'signup', emailDomain: 'gmail.com', captchaTokenStatus: '[redacted]', captchaFailure: false, error: {…}}
timestamp
:
"2026-04-04T19:16:26.687Z"
[[Prototype]]
:

C:\Users\tommy\OneDr…ast.service.ts:1610 [ProfileService] resendSignUpCode.captcha.verify.request.failure
Object
logProfileService @ C:\Users\tommy\OneDr…ast.service.ts:1610
?anon*0* @ C:\Users\tommy\OneDr…ast.service.ts:2331
C:\Users\tommy\OneDr…ast.service.ts:1610 [ProfileService] resendSignUpCode.request.failure      
Object
captchaFailure
:
true
captchaTokenStatus
:
"missing"
emailDomain
:
"gmail.com"
errorMessage
:
"captcha verification process failed"
hasCaptchaToken
:
false
[[Prototype]]
:
Object

Looking at logs looks like the sign up failed first then the email failed also when I tried htting resend

On the buy parsecast premium page we have the "or buy a credit pack" this is not a thing anymor eonly premium and nothing else.

Cannot generate a reddit episode with this input : /s/lcVghEfmgc
C:\Users\tommy\OneDr…client-logger.ts:92 [parsecast:audio-service]
{timestamp: '2026-04-04T19:20:32.862Z', level: 'warn', context: 'audio-service', event: 'generation-job.submit.failed', metadata: {…}}
context
:
"audio-service"
event
:
"generation-job.submit.failed"
level
:
"warn"
metadata
:
{requestId: 'mobile-1775330431980', status: 500, title: 'Request failed', detail: 'Internal Server Error', problemType: 'urn:parsecast:problems:function-request-failed'}
timestamp
:
"2026-04-04T19:20:32.862Z"
[[Prototype]]
:
Object
logWithLevel @ C:\Users\tommy\OneDr…client-logger.ts:92
write @ C:\Users\tommy\OneDr…lient-logger.ts:135
warn @ C:\Users\tommy\OneDr…lient-logger.ts:115
?anon*0* @ C:\Users\tommy\OneDr…ast.service.ts:1060
C:\Users\tommy\OneDr…client-logger.ts:92 [parsecast:generation-hook]
{timestamp: '2026-04-04T19:20:32.871Z', level: 'warn', context: 'generation-hook', event: 'generation.result.error', metadata: {…}}
logWithLevel @ C:\Users\tommy\OneDr…client-logger.ts:92
write @ C:\Users\tommy\OneDr…lient-logger.ts:135
warn @ C:\Users\tommy\OneDr…lient-logger.ts:115
?anon*0* @ C:\Users\tommy\OneDr…GenerateAudio.ts:92
C:\Users\tommy\OneDr…client-logger.ts:92 [parsecast:audio-store]
{timestamp: '2026-04-04T19:20:32.880Z', level: 'warn', context: 'audio-store', event: 'audio.error.set', metadata: {…}}
logWithLevel @ C:\Users\tommy\OneDr…client-logger.ts:92
write @ C:\Users\tommy\OneDr…lient-logger.ts:135
warn @ C:\Users\tommy\OneDr…lient-logger.ts:115
anonymous @ C:\Users\tommy\OneDr…e\audioSlice.ts:101
setAudioError @ C:\Users\tommy\OneDr…re\audioSlice.ts:98
?anon*0* @ C:\Users\tommy\OneDr…GenerateAudio.ts:99

do a deep dive here, use supabase mcp to look at logs for the email and auth failurse along with these edge function failures.

Remove the stale search quota/abuse backend artifacts and retired config.
