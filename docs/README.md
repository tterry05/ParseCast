# ThreadCast Documentation

This directory contains all project documentation organized by feature and topic.

## Structure

```
docs/
├── supabase/             # Supabase operational workflow docs
│   ├── README.md         # Overview of Supabase docs
│   ├── QUICKSTART.md     # Fast command sequence
│   └── WORKFLOW.md       # End-to-end migration/function/type process
│
├── premium-features/     # Premium tier features documentation
│   ├── README.md        # Overview and feature comparison
│   ├── QUICKSTART.md    # 10-minute setup guide
│   ├── INDEX.md         # Documentation index
│   ├── IMPLEMENTATION_GUIDE.md      # Complete technical reference
│   └── IMPLEMENTATION_SUMMARY.md    # What was built
│
└── README.md            # This file
```

## Quick Links

### Getting Started
- [Supabase Update Quickstart](./supabase/QUICKSTART.md)
- [Premium Features Overview](./premium-features/README.md)
- [Quick Start Guide](./premium-features/QUICKSTART.md) - Setup in 10 minutes

### For Developers
- [Supabase Update Workflow](./supabase/WORKFLOW.md)
- [Implementation Guide](./premium-features/IMPLEMENTATION_GUIDE.md)
- [Implementation Summary](./premium-features/IMPLEMENTATION_SUMMARY.md)

### For Product/Business
- [Feature Comparison](./premium-features/README.md#feature-comparison)
- [Pricing Strategy](./premium-features/README.md#pricing-strategy)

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

### Supabase Operations
Operational documentation for safe Supabase updates including:
- Migration creation and rollout with CLI
- Database lint checks and security hardening patterns
- Edge function secret management and deployment
- Regenerating `src/types/supabase.generated.ts`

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
