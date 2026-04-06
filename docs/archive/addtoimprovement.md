I want to see subreddit on the hot stories page on the episode cards also I ant to see voice.

We STILL have an issue with the now playing view and using the back button. The expected behavior is that we see the now playing bottom overlay along with the navbar, the transition it smooth and is a top to bottom transition. What is currently going on is the bottom nav bar does show but that navbar and the now playing overlap render over each other incorrectly, also when we hit the button to reutrn the scren that really rough transition is a probabl like the whole page flickers for a second.

Remove the "now playing" card from the create screen

On voice settings screen, the badges try to render over each other if the voice name is long like it renders underneath the play button

I STILL see the "Only 0 characters left. Watch a video to add +5000 more." We do not want this anymore or anything about user character counts, they just get the lifetime generations when starting app for the first time then after sign up.

Podcast mode cannot be unlocked by watching an ad remove this.

In podcast mode put something to say its experimental feature.

On the episode cards on the hot this week page, show if the episode is narration or podcast mode and let users search by this in the more filters view.

We still are having issues generating episodes of any kind and getting this eror. This is STILL a issue we need to solve.
LOG [parsecast:bootstrap] {"context": "bootstrap", "event": "bootstrap.ready", "level": "info", "metadata": {"captchaEnabled": true, "elapsedMs": 1686, "fromStatus": "loading", "hasCaptchaToken": "[redacted]", "toStatus": "ready"}, "timestamp": "2026-04-05T19:27:23.002Z"}
LOG [parsecast:generation-hook] {"context": "generation-hook", "event": "generation.start", "level": "info", "metadata": {"hasInlineRedditPayload": false, "mode": "narration", "podcastGuestVoiceId": null, "podcastHostVoiceId": null, "redditInputHost": "www.reddit.com", "redditInputLength": 51, "redditInputPathPreview": "/r/CrimsonDesert/s/e9RVCJOaNR", "requestId": "mobile-1775417266337", "voiceId": "Puck"}, "timestamp": "2026-04-05T19:27:46.344Z"}
LOG [parsecast:audio-store] {"context": "audio-store", "event": "audio.status.updated", "level": "debug", "metadata": {"currentEpisodeId": null, "from": "idle", "to": "loading"}, "timestamp": "2026-04-05T19:27:46.346Z"}
LOG [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.start", "level": "info", "metadata": {"mode": "narration", "podcastGuestVoiceId": null, "podcastHostVoiceId": null, "redditInputHost": "www.reddit.com", "redditInputLength": 51, "redditInputPathPreview": "/r/CrimsonDesert/s/e9RVCJOaNR", "requestId": "mobile-1775417266337", "triggerSource": "home", "voiceId": "Puck"}, "timestamp": "2026-04-05T19:27:46.351Z"}
WARN [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.failed", "level": "warn", "metadata": {"detail": "Internal Server Error", "problemType": "urn:parsecast:problems:function-request-failed", "requestId": "mobile-1775417266337", "status": 500, "title": "Request failed"}, "timestamp": "2026-04-05T19:27:47.090Z"}
WARN [parsecast:generation-hook] {"context": "generation-hook", "event": "generation.result.error", "level": "warn", "metadata": {"detail": "Internal Server Error", "problemType": "urn:parsecast:problems:function-request-failed", "requestId": "mobile-1775417266337", "status": 500, "title": "Request failed"}, "timestamp": "2026-04-05T19:27:47.092Z"}
WARN [parsecast:audio-store] {"context": "audio-store", "event": "audio.error.set", "level": "warn", "metadata": {"currentEpisodeId": null, "errorMessage": "Internal Server Error", "statusBeforeError": "loading"}, "timestamp": "2026-04-05T19:27:47.093Z"}
You MUST use supabase to figure out this error and what is going on, you must test that the supabase edge function is working correctly by testing it yourself before finishing your work.

We STILL have issues about playing audio from now playing page. Some issues include I hit play button then hit the button to go to next epsisode the previous audio continues to play then if I hit the button to start next we have two audio playing at once.

We need a button on the now playing screen for users to download if they have premium and save to playlist if signed in, hide these buttons if they don't meet criteria to see it

Signing out doesn't work correctly
INFO [ProfileService] bootstrapAnonymousSession.signIn.start {"captchaTokenStatus": "missing", "hasCaptchaToken": false}
ERROR [ProfileService] bootstrapAnonymousSession.captcha.verify.request.failure {"captchaTokenStatus": "missing", "errorMessage": "captcha verification process failed"}

Call Stack
construct (<native>)
apply (<native>)
\_construct (node_modules\@babel\runtime\helpers\construct.js)
Wrapper (node_modules\@babel\runtime\helpers\wrapNativeSuper.js)
construct (<native>)
\_callSuper (node_modules\@babel\runtime\helpers\callSuper.js)
NamelessError (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
captureCurrentStack (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
HMRClient.log (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
console.level (node_modules\react-native\Libraries\Core\setUpDeveloperTools.js)
logProfileService (src\services\parsecast.service.ts)
ProfileService#bootstrapAnonymousSession (src\services\parsecast.service.ts)
next (<native>)
asyncGeneratorStep (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
\_next (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
tryCallOne (address at (InternalBytecode.js:1:1180)
anonymous (address at (InternalBytecode.js:1:1874)
ERROR [ProfileService] bootstrapAnonymousSession.signIn.failed {"captchaTokenStatus": "missing", "errorMessage": "captcha verification process failed", "hasCaptchaToken": false}

Call Stack
construct (<native>)
apply (<native>)
\_construct (node_modules\@babel\runtime\helpers\construct.js)
Wrapper (node_modules\@babel\runtime\helpers\wrapNativeSuper.js)
construct (<native>)
\_callSuper (node_modules\@babel\runtime\helpers\callSuper.js)
NamelessError (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
captureCurrentStack (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
HMRClient.log (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
console.level (node_modules\react-native\Libraries\Core\setUpDeveloperTools.js)
logProfileService (src\services\parsecast.service.ts)
ProfileService#bootstrapAnonymousSession (src\services\parsecast.service.ts)
next (<native>)
asyncGeneratorStep (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
\_next (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
tryCallOne (address at (InternalBytecode.js:1:1180)
anonymous (address at (InternalBytecode.js:1:1874)
ERROR [ProfileService] bootstrapSession.anonymousSignIn.failed {"errorMessage": "Captcha verification failed. Please complete the check and try again.", "hasCaptchaToken": false}

Call Stack
construct (<native>)
apply (<native>)
\_construct (node_modules\@babel\runtime\helpers\construct.js)
Wrapper (node_modules\@babel\runtime\helpers\wrapNativeSuper.js)
construct (<native>)
\_callSuper (node_modules\@babel\runtime\helpers\callSuper.js)
NamelessError (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
captureCurrentStack (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
HMRClient.log (node_modules\@expo\metro-runtime\src\metroServerLogs.native.ts)
console.level (node_modules\react-native\Libraries\Core\setUpDeveloperTools.js)
logProfileService (src\services\parsecast.service.ts)
ProfileService#bootstrapSession (src\services\parsecast.service.ts)
throw (<native>)
asyncGeneratorStep (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
\_throw (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
tryCallOne (address at (InternalBytecode.js:1:1180)
anonymous (address at (InternalBytecode.js:1:1874)

If a user tries to create an account, then doesn't verify, goes back and tries to sign in we need to explictly tell them to finish creating their account or just send them a verification email with the otp code again.

Our emails are not being sent out correctly from the app side, such as the verification email. I verified this by sending a test email from supabase dashboard. I CONFIRMED THIS IS JUST THE RESEND CODE EMAIL, creating account verification email works fine its just the like resend email that doesn't work.

I also cannot delete account from mobile side, it gives an error related to the captcha. It might actually be working but then we are like stuck in limbo from auth side, like it looks like were signed in and we can't sign out at all but my account was actually deleted.
