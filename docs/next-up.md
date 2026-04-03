Next up things to work on:

Cannot sign in, I think we might have something wrong with the captcha system. No like actual captcha is isplayed I just press a button and it laods for a second then lets me into app, not sure if that is right or not, maybe do some reasearch here to see if our implementation is right: INFO [ProfileService] signInWithEmail.captcha.verify.request.result {"emailDomain": "gmail.com", "result": "token-attached"}
ERROR [ProfileService] signInWithEmail.request.failure {"captchaFailure": false, "captchaTokenStatus": "received", "emailDomain": "gmail.com", "errorMessage": "Invalid login credentials", "hasCaptchaToken": true}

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
ProfileService#signInWithEmail (src\services\parsecast.service.ts)
next (<native>)
asyncGeneratorStep (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
\_next (node_modules\@babel\runtime\helpers\asyncToGenerator.js)
tryCallOne (address at (InternalBytecode.js:1:1180)
anonymous (address at (InternalBytecode.js:1:1874)
ERROR [parsecast:account-auth]

Loading hot stories should be client side cached so in between going to that page and others it doesn't have to re-fetch every time.

Remove the large hot this week subheader, just have the top say "Hot This Week"

Have the filters be more consise, have subreddit searchable, make sure there is a limit of like 50 returned but they can go to other pages.

Turn this also into like a search page where they can search off of the similar things, make sure the queries here are optimized and we have the right indexes.

In the now playing screen I want this UI to be ALOT more like spotify, do reasearch on what they do for their now playing screen and make it more similar to that, also add a progress bar and make sure the episode title and podcast title are more prominent. Make the UI for for increasing/decreasing time easier. Add in speed up and slow down buttons from 0.5x to 2x. For the hot stories, the next up story in the list is there next up and the previous one before is the previous one, make sure that is clear in the UI. Figure out a easy technical way to do this.

On teh home screen and library screen we see the like playbar on the bottom with the current audio, it is slightly above the bottom nav bar so they need to be touching so it needs to mvoe down, make sure it also displays on all other pages like settings hot and account.

We have uncommitted changes on the website projects/parsecaseweb the code changes there are not what I want. I wanted to update teh admin features to remove depricated things and add a few new admin featuers to the app that you think off this would require app cahgnes along with web. The ask I want is that you go through the feature flags and admin controsl we have and see if they are still in the app, if they are not remove them, some things to remove include everything related to admin curated runs, like increasing character amount for user as now it is a quota.
