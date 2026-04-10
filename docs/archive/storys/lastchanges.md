I am ready to make the final changes and make a full release build to test end to end including premium subscription and making sure ads work. Your goal is to make this ready by ensurin gthose systems are ready to go and that everything is ready, mainly revenuecat and admob integration. 

From there here are outstanding things to make storys for

idk why we have this but index.js at root was added I do not know why

Emergency stop is not enforced at bootstrap: app logs show bootstrap.lockdown.fetch.failed with 405 Method Not Allowed (lockdown-status expects GET while the app call path is invoking it as POST).


Banner disable behavior is inconsistent: banner can still render when banner_enabled=false if banner message/type remain populated.

Get correct keys and setup for admob and revenuecat for testing and a checklist of what they need to be for production.

On playlists, make the UI much better, use frontend design skill, mostly talking about like within playlists its bad.

I think we need to stream audio to client, I think right now it sends all at once and we sometimes get long load times.

Move the speed icon in the now playing screen to be higher on the ui, same place as the save to playlist button, it is below it currently so the screen is scrollable which it shouldn't be.

The now playing overlay when on another screen from it, the play icon does not show up.

When a user generates a episode, durings transcription tell the AI to see if the reddit post was removed by moderators and if so stop generation refund credit and give user a message saying that the post was removed.

Give users a ability to remove episodes from their library, it will still keep it for others to see if they search for it but no longe rin their library. make sure its like a "select all" type of thing so they can select multiple episodes and remove them at once.

Update the UI of the account page, use frontend design skills to make it look better, also add a section for subscription management and show the user their current subscription status and options to manage it.

We are having some conflicting things in the profile screen, on settings screen for user tommyterry2005@gmail.com it says free but on sttings page I can do premium features like different voice might be a revenuecat test api key issue however that is the key on my build i am testing a release standalone build.

Podcast mode should let users select which two voices they want to use for the podcast.

On the create screen, when I opened app for first time before I sign in I didn't see anything with like 3/3 generations left also there is nothing in app saying that users get 3 more generations for signing up which I want.

Inspect database to see if we did anything for testing purposes for these errors with generations or premium things.

We need to support reddit.../s/{id} links for episode generation as well as reddit.../r/{subreddit}/comments/{id} links. doesn't seem to work currently

I tried generating a episode on free account, got no error but like it looked like it didn't work and there was nothing on the UI to say what was happening. Its supposed to like show us that it is queued and currently generating and like whenever its done no matter where we are in the app it should show us that the episode is done and we can listen to it. 

Lastly, create a testing document, document behavior before and expected behavior after. tell agent to use mobile mcp for testing and to be incredibily throughoh and document any bugs or issues they find and to make sure to test only on android.

