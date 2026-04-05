On the hot this week page, on individual episodes there is text that is like "rising in the feed..." it is very repetitive and I just don't want this at all or anything here, I think on the episode card we just have title icon nuber in list likes plays then the ability to like and download.

On the parsecast preimum like popup, it doesn't take up the entire screen. Like the very top bleeds into whatever page the user was on previously.

I tried to use the "resend code" button and it didn't work, or atleast I didn't get email. There are lots of places this can fail so try to figure out a way to help me debug this like is it resend side or supabase or client app or domain config.
26-04-05T16:24:00.001Z"}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.verify.request.start", "level": "info", "metadata": {"captchaTokenStatus": "[redacted]", "emailDomain": "gmail.com", "mode": "resend-code"}, "timestamp": "2026-04-05T16:24:00.003Z"}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.verify.request.result", "level": "info", "metadata": {"emailDomain": "gmail.com", "mode": "resend-code", "result": "token-attached"}, "timestamp": "2026-04-05T16:24:00.004Z"}
INFO [ProfileService] resendSignUpCode.request.start {"captchaConfigured": true, "captchaTokenStatus": "received", "emailDomain": "gmail.com", "hasCaptchaToken": true}
INFO [ProfileService] resendSignUpCode.request.success {"captchaTokenStatus": "received", "emailDomain": "gmail.com", "hasCaptchaToken": true}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.resend.request.success", "level": "info", "metadata": {"captchaTokenStatus": "[redacted]", "emailDomain": "gmail.com", "mode": "resend-code"}, "timestamp": "2026-04-05T16:24:00.342Z"}

I don't think we can hit the sign in button if our keyboard is up, make sure we can and like if the user hits enter on the password side and they already have email lets send out the form.

We STILL do not have the now playing layout when you leave from the scren correct. When this happens, it takes you back to whatever page you were on and shows the now playing bottom overlay on the bottom like the simple view with just name user icon and play button, the bottom nav bar DOES NOT SHOW. We have been struggling here so you must figure out a solution and also figure out why the current solution is not working and why your fix will.

On the hot this week, on the episode card show if it is podcast mode or episode mode.

Have podcast mode filter on hot this week page.

On the create screen, remove the good morning header

On create screen we still have a thing that says "zero characters left watch a video ad to add +5000 cgarcters" We do not have this anymore. Users get 2 lifetime generations (changing this from 3), then when they signup we reward them with 3 more generations. Make it obvious on the create screen that users get 3 extra generations for signing up. So also remove the sign in to keep your stories synced say like create an account to get 3 extra generations and keep stories synced.

Remove "podcast mode is locked watch 1 minute add to unlock, its only pro feature.

console logs stop coming in after this console log happens LOG Expo Go app detected. Using RevenueCat in Browser Mode.

Still getting errors about generating episodes. You really need to figure this out and make a solution you are 100% confident in, these are the client side logs use supabase mcp to see errors on that side to see whats going on.
LOG [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.start", "level": "info", "metadata": {"mode": "narration", "podcastGuestVoiceId": null, "podcastHostVoiceId": null, "redditInputHost": "www.reddit.com", "redditInputLength": 51, "redditInputPathPreview": "/r/CrimsonDesert/s/sVTFeTGXCS", "requestId": "mobile-1775407076094", "triggerSource": "home", "voiceId": "Puck"}, "timestamp": "2026-04-05T16:37:56.116Z"}
WARN [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.failed", "level": "warn", "metadata": {"detail": "Internal Server Error", "problemType": "urn:parsecast:problems:function-request-failed", "requestId": "mobile-1775407076094", "status": 500, "title": "Request failed"}, "timestamp": "2026-04-05T16:37:56.944Z"}
WARN [parsecast:generation-hook] {"context": "generation-hook", "event": "generation.result.error", "level": "warn", "metadata": {"detail": "Internal Server Error", "problemType": "urn:parsecast:problems:function-request-failed", "requestId": "mobile-1775407076094", "status": 500, "title": "Request failed"}, "timestamp": "2026-04-05T16:37:56.952Z"}
WARN [parsecast:audio-store] {"context": "audio-store", "event": "audio.error.set", "level": "warn", "metadata": {"currentEpisodeId": null, "errorMessage": "Internal Server Error", "statusBeforeError": "loading"}, "timestamp": "2026-04-05T16:37:56.959Z"}
