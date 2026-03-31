# ThreadCast Documentation

This directory contains all project documentation organized by feature and topic.

## Structure

```
docs/
├── supabase/             # Supabase operational workflow docs
│   ├── README.md         # Overview of Supabase docs
│   ├── QUICKSTART.md     # Fast command sequence
│   ├── SMTP_AUTH_EMAIL_GUIDE.md  # Auth email SMTP setup guide
│   └── WORKFLOW.md       # End-to-end migration/function/type process
│
├── launch/               # Launch readiness execution docs
│   ├── README.md         # Launch docs index and execution order
│   ├── launch-readiness-master-guide.md
│   ├── guides/           # Individual setup guides (RevenueCat, AdMob, Play, web, Resend)
│   └── agent-stories/    # Copilot-executable implementation stories
│
├── grant-spec.md         # Large grant-focused product expansion specification
│
├── storys/               # Staged user-story backlog (epics + priorities)
│   ├── README.md         # Story backlog index
│   ├── stage-1-founder-priorities/
│   └── stage-2-could-have/
│
├── marketing/            # Marketing strategy and creative docs
│   ├── README.md         # Marketing docs index
│   ├── audience-segmentation-and-messaging.md
│   ├── channel-roi-targeting-and-promotions.md
│   ├── copy-and-prompt-library.md
│   └── go-to-market-and-launch-experiments.md
│
├── premium-features/     # Premium tier features documentation
│   ├── README.md        # Overview and feature comparison
│   ├── QUICKSTART.md    # 10-minute setup guide
│   ├── INDEX.md         # Documentation index
│   ├── IMPLEMENTATION_GUIDE.md      # Complete technical reference
│   └── IMPLEMENTATION_SUMMARY.md    # What was built
│
├── legal/                # Legal policies and Play Store readiness docs
│   ├── README.md
│   ├── privacy-policy.md
│   ├── terms-and-conditions.md
│   └── google-play-launch-checklist.md
│
└── README.md            # This file
```

## Quick Links

### Getting Started
- [Launch Readiness Hub](./launch/README.md)
- [Launch Readiness Master Guide](./launch/launch-readiness-master-guide.md)
- [Supabase Update Quickstart](./supabase/QUICKSTART.md)
- [Supabase SMTP Auth Email Guide](./supabase/SMTP_AUTH_EMAIL_GUIDE.md)
- [Grant Expansion Specification](./grant-spec.md)
- [Story Backlog (Stages + Epics)](./storys/README.md)
- [Marketing Operating Kit](./marketing/README.md)
- [Premium Features Overview](./premium-features/README.md)
- [Quick Start Guide](./premium-features/QUICKSTART.md) - Setup in 10 minutes
- [Legal Docs + Play Launch Checklist](./legal/README.md)

### For Developers
- [Supabase Update Workflow](./supabase/WORKFLOW.md)
- [Implementation Guide](./premium-features/IMPLEMENTATION_GUIDE.md)
- [Implementation Summary](./premium-features/IMPLEMENTATION_SUMMARY.md)

### For Product/Business
- [Grant Expansion Specification](./grant-spec.md)
- [Story Backlog (Stages + Epics)](./storys/README.md)
- [Feature Comparison](./premium-features/README.md#feature-comparison)
- [Pricing Strategy](./premium-features/README.md#pricing-strategy)
- [Audience Segmentation & Messaging](./marketing/audience-segmentation-and-messaging.md)
- [GTM Plan & Launch Experiments](./marketing/go-to-market-and-launch-experiments.md)
- [Privacy Policy](./legal/privacy-policy.md)
- [Terms & Conditions](./legal/terms-and-conditions.md)
- [Google Play Launch Checklist](./legal/google-play-launch-checklist.md)

### For Launch Operations
- [Launch Readiness Hub](./launch/README.md)
- [Master Launch Plan](./launch/launch-readiness-master-guide.md)
- [RevenueCat Production Setup](./launch/guides/revenuecat-production-setup.md)
- [AdMob Production Setup](./launch/guides/admob-production-setup.md)
- [Play Store Release Guide](./launch/guides/play-store-application-and-release-guide.md)
- [Website Deployment Guide](./launch/guides/website-deployment-guide.md)
- [Resend + Supabase SMTP Guide](./launch/guides/resend-domain-and-supabase-smtp-guide.md)
- [Copilot Agent Stories](./launch/agent-stories/README.md)

## What's Documented

### Premium Features
Comprehensive documentation for ThreadCast Pro tier including:
- Offline downloads with 5GB storage
- Custom playlists
- Unlimited library for Pro users
- Premium voice options
- User preferences and analytics
- Database schema and migrations
- Service APIs and React hooks
- Security and RLS policies
- Pricing recommendations

### Grant Expansion Plan
Comprehensive grant-focused roadmap including:
- Founder-requested UX and system changes
- Hot Stories automation and reliability strategy
- Search and discovery expansion with quota models
- Audio ad monetization design for free tier
- Voice variant cache policy and storage scale strategy
- Segment-driven "could-have" feature catalog

### Story Backlog
Execution-ready staged story documentation including:
- Stage 1 founder-priority stories
- Stage 2 lower-priority could-have stories
- Epic-based folder organization
- Priority-numbered story files (`1-...` highest to `10-...` lowest)

### Supabase Operations
Operational documentation for safe Supabase updates including:
- Migration creation and rollout with CLI
- Database lint checks and security hardening patterns
- Edge function secret management and deployment
- Regenerating `src/types/supabase.generated.ts`

### Launch Readiness
Operational launch documentation including:
- End-to-end app store readiness planning
- RevenueCat and AdMob production setup checklists
- Play Store release and compliance execution
- Website and legal URL deployment guidance
- Resend domain and SMTP production setup
- Copilot-executable launch implementation stories

## Contributing to Docs

When adding new features:
1. Create feature directory under `docs/`
2. Include README.md with overview
3. Add QUICKSTART.md if applicable
4. Document technical details in separate files
5. Update this index

## Documentation Standards

- Use Markdown formatting
- Include code examples
- Add deployment checklists
- Document security considerations
- Keep pricing/business docs separate from technical docs
- Use clear headings and table of contents

## Support

For documentation questions:
- Check the relevant feature folder
- Review the QUICKSTART guides
- See IMPLEMENTATION guides for technical details
