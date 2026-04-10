Add in a step in the gemini like transcription createtion when we take raw reddit text and turn it into script, add a flag if the content includes swearing so we can filter that out for users, backfil the database by just saying all of them have swearing in them. You will need to do database update and probably put this on epsiode table then in the app add a setting on the hot this week page, on the settings page give the user a setting to block bad language, also In the website there is admin controls about nsfw content. just completelly block all of this put it in terms of use show it in the app and like if a user uploads conent that is nsfw refund credit and tell them that we believe it isn't appropriate.

Create a new page on the website at projects/parsecastweb add a /delete in here users can only sign in and when they do they have option to delete account as well as delete data (without delete account) like this would delete any playlists they have or any other identifiable stuff fin database just turn it to like anonymous

On the search page, make it more obvious when a user is searching like show a loading icon on the search button.

Loading app is almost too slow, so I want to try to improve this, similarlly the first load of hot this week is also slow. Try to figure this out maybe make indexes or maybe its a client side thing we can improve on.

Out now playing over isn't rendering correctly. I am putting a picture of what this looks like at the root called "nowplayingissue.png" look at this to figure out what is going wrong. What I want is when the user clicks back from now playing a smooth top to bottom animation happens and it renders correctly just above the navbar.

I added voices for laomedeia leda pulcherrima zephyr lets these be selectable in app and usable, also we have admin config to contorl default user, I made it a different voice but the mobile app still shows puck as default unless I set it to a invalid one and it defaulted back.

cannot sign into account...
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.challenge.start", "level": "info", "metadata": {"emailDomain": "gmail.com", "mode": "signin"}, "timestamp": "2026-04-06T04:18:18.328Z"}
LOG [TypeError: Cannot read property 'major' of undefined]
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.message.received", "level": "debug", "metadata": {"hasPendingRequest": true, "payloadTag": "token-value", "success": true}, "timestamp": "2026-04-06T04:18:21.319Z"}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.request.start", "level": "info", "metadata": {"captchaConfigured": true, "captchaTokenStatus": "[redacted]", "emailDomain": "gmail.com", "hasPassword": "[redacted]", "isAnonymous": true, "mode": "signin"}, "timestamp": "2026-04-06T04:18:21.333Z"}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.verify.request.start", "level": "info", "metadata": {"captchaTokenStatus": "[redacted]", "emailDomain": "gmail.com", "mode": "signin"}, "timestamp": "2026-04-06T04:18:21.336Z"}
LOG [parsecast:account-auth] {"context": "account-auth", "event": "auth.captcha.verify.request.result", "level": "info", "metadata": {"emailDomain": "gmail.com", "mode": "signin", "result": "token-attached"}, "timestamp": "2026-04-06T04:18:21.338Z"}
INFO [ProfileService] signInWithEmail.request.start {"captchaConfigured": true, "captchaTokenStatus": "received", "emailDomain": "gmail.com", "hasCaptchaToken": true, "hasPassword": true}
INFO [ProfileService] signInWithEmail.captcha.verify.request.start {"captchaTokenStatus": "received", "emailDomain": "gmail.com"}
INFO [ProfileService] signInWithEmail.captcha.verify.request.result {"emailDomain": "gmail.com", "result": "token-attached"}
INFO [ProfileService] signInWithEmail.request.success {"captchaTokenStatus": "received", "emailDomain": "gmail.com", "hasCaptchaToken": true, "userId": "1a7f0091-464b-4e6d-9cd3-59b905b112e2"}
WARN [ProfileService] ensureProfile.userQuota.upsert.failed {"errorMessage": "permission denied for table user_quotas", "userId": "1a7f0091-464b-4e6d-9cd3-59b905b112e2"}
ERROR [parsecast:account-auth]

I can create an account even if that email is already used that is a no no...

Tried generating an episode and got reddit 403 error shown in app, it was shown as an alert which is really bad not user like usable...

I restarted app and tried the same id again and got this error which I would say is also unexpected
LOG [parsecast:generation-hook] {"context": "generation-hook", "event": "generation.start", "level": "info", "metadata": {"hasInlineRedditPayload": false, "mode": "narration", "podcastGuestVoiceId": null, "podcastHostVoiceId": null, "redditInputHost": null, "redditInputLength": 10, "redditInputPathPreview": "BnPl7fZJxr", "requestId": "mobile-1775449298048", "voiceId": "Puck"}, "timestamp": "2026-04-06T04:21:38.057Z"}
LOG [parsecast:audio-store] {"context": "audio-store", "event": "audio.status.updated", "level": "debug", "metadata": {"currentEpisodeId": null, "from": "idle", "to": "loading"}, "timestamp": "2026-04-06T04:21:38.059Z"}
LOG [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.start", "level": "info", "metadata": {"mode": "narration", "podcastGuestVoiceId": null, "podcastHostVoiceId": null, "redditInputHost": null, "redditInputLength": 10, "redditInputPathPreview": "BnPl7fZJxr", "requestId": "mobile-1775449298048", "triggerSource": "home", "voiceId": "Puck"}, "timestamp": "2026-04-06T04:21:38.066Z"}
WARN [parsecast:audio-service] {"context": "audio-service", "event": "generation-job.submit.failed", "level": "warn", "metadata": {"detail": "insert or update on table \"generation_jobs\" violates foreign key constraint \"generation_jobs_anonymous_device_id_fkey\"", "problemType": "urn:parsecast:problems:generation-job-create-failed", "requestId": "mobile-1775449298048", "status": 500, "title": "Generation queue unavailable"}, "timestamp": "2026-04-06T04:21:39.454Z"}
WARN [parsecast:generation-hook] {"context": "generation-hook", "event": "generation.result.error", "level": "warn", "metadata": {"detail": "insert or update on table \"generation_jobs\" violates foreign key constraint \"generation_jobs_anonymous_device_id_fkey\"", "problemType": "urn:parsecast:problems:generation-job-create-failed", "requestId": "mobile-1775449298048", "status": 500, "title": "Generation queue unavailable"}, "timestamp": "2026-04-06T04:21:39.463Z"}
WARN [parsecast:audio-store] {"context": "audio-store", "event": "audio.error.set", "level": "warn", "metadata": {"currentEpisodeId": null, "errorMessage": "insert or update on table \"generation_jobs\" violates foreign key constraint \"generation_jobs_anonymous_device_id_fkey\"", "statusBeforeError": "loading"}, "timestamp": "2026-04-06T04:21:39.471Z"}

Whatever this error is it is preventing me from ever being able to try to generate an episode

Look through all of our client side error handling and make sure it user friendly

Add a report issue feature to app, this should be super simple one table in database with info as you need, it is displayed on admin page in web project at projects/parsecastweb very simple like ui here just like checkbox if the issue is done.

Sometimes when the now playing screen is loading it loads pretty slow and not all the ui renders correctly like it never loads or takes awhile like the button icons on bottom.

Still have issue where if I start audio then go to next episode the audio from the previous one continues to play.

On the now playing screen, I am able to scroll up and down, this is a no no this should be like a static screen.
