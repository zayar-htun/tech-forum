// Demo data. Run with:  npm run db:seed -w apps/api
// WARNING: deletes all existing data first.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const now = Date.now();
const ago = (hours: number) => new Date(now - hours * 3600_000);
const inDays = (days: number) => new Date(now + days * 86400_000);

async function main() {
  // Clear tables (children first)
  await prisma.adEvent.deleteMany();
  await prisma.ad.deleteMany();
  await prisma.adCampaign.deleteMany();
  await prisma.answerVote.deleteMany();
  await prisma.questionVote.deleteMany();
  await prisma.answer.deleteMany();
  await prisma.question.deleteMany();
  await prisma.category.deleteMany();
  await prisma.advertiserProfile.deleteMany();
  await prisma.lawyerProfile.deleteMany();
  await prisma.user.deleteMany();

  const base = { emailVerified: true, country: 'AE', city: 'Dubai' };

  // ----- users -----
  const admin = await prisma.user.create({
    data: { ...base, name: 'Admin', email: 'admin@demo.com', role: 'admin' },
  });
  const lawyer = await prisma.user.create({
    data: {
      ...base,
      name: 'Sara Al Mansoori',
      email: 'lawyer@demo.com',
      role: 'lawyer',
      reputation: 16,
      lawyerProfile: {
        create: {
          licenseNumber: 'DXB-12345',
          licenseAuthority: 'Dubai Legal Affairs Department',
          verificationStatus: 'approved',
          verifiedAt: ago(390),
          verifiedById: admin.id,
          firmName: 'Al Mansoori Advocates',
          title: 'Senior Associate',
          bio: 'Employment and property disputes, 9 years in UAE courts.',
          practiceAreas: ['employment', 'property'],
          languages: ['English', 'Arabic'],
          yearsExperience: 9,
          locations: ['Dubai', 'Sharjah'],
          acceptsConsultations: true,
          consultationFee: 500,
          isFeatured: true,
          featuredUntil: inDays(30),
        },
      },
    },
  });
  const user = await prisma.user.create({
    data: { ...base, name: 'Ahmed K.', email: 'user@demo.com', role: 'user', reputation: 1 },
  });
  const advertiser = await prisma.user.create({
    data: {
      ...base,
      name: 'Gulf Homes Marketing',
      email: 'advertiser@demo.com',
      role: 'advertiser',
      advertiserProfile: {
        create: {
          companyName: 'Gulf Homes Real Estate',
          businessType: 'real_estate',
          tradeLicenseAuthority: 'Dubai Department of Economy and Tourism (DET)',
          contactName: 'Rania Saeed',
          contactPhone: '+971 50 222 3344',
          website: 'https://example.com',
          tradeLicenseNumber: 'TL-998877',
          billingEmail: 'billing@example.com',
          balance: 2000,
          status: 'approved',
          approvedById: admin.id,
          approvedAt: ago(190),
        },
      },
    },
    include: { advertiserProfile: true },
  });

  // ----- categories -----
  const categories = [
    ['employment', 'Employment & Labour', 'العمل والعمال', 'Contracts, end of service, termination, visas'],
    ['property', 'Property & Rental', 'العقارات والإيجار', 'Tenancy, landlords, deposits, real estate'],
    ['family', 'Family', 'الأسرة', 'Marriage, divorce, custody, inheritance'],
    ['business', 'Business & Corporate', 'الأعمال والشركات', 'Company setup, partnerships, contracts'],
    ['criminal', 'Criminal', 'الجنائي', 'Police cases, travel bans, fines'],
    ['consumer', 'Consumer', 'حماية المستهلك', 'Refunds, warranties, online purchases'],
  ];
  const cat: Record<string, string> = {};
  for (const [i, [slug, name, nameAr, description]] of categories.entries()) {
    cat[slug] = (await prisma.category.create({ data: { slug, name, nameAr, description, sortOrder: i + 1 } })).id;
  }

  // ----- questions, answers, votes -----
  const q1 = await prisma.question.create({
    data: {
      title: 'Is my employer allowed to hold my passport?',
      body: 'My company has kept my passport since I joined 8 months ago. They say it is "company policy". Can they legally do this and how do I get it back?',
      categoryId: cat.employment,
      jurisdiction: 'Dubai, UAE',
      authorId: user.id,
      score: 1,
      answerCount: 1,
      createdAt: ago(30),
      votes: { create: { userId: lawyer.id, value: 1 } },
    },
  });
  await prisma.answer.create({
    data: {
      questionId: q1.id,
      authorId: lawyer.id,
      body: "Generally, employers are not permitted to keep an employee's passport without their consent. You can request it back in writing, and if they refuse, you can raise a complaint with the labour authority. Keep copies of all your messages.",
      accepted: true,
      score: 1,
      createdAt: ago(20),
      votes: { create: { userId: user.id, value: 1 } },
    },
  });
  await prisma.question.create({
    data: {
      title: 'Landlord refusing to return security deposit',
      body: 'I moved out and handed over the keys 2 months ago. The flat was in good condition but the landlord is ignoring my messages about the deposit. What are my options?',
      categoryId: cat.property,
      jurisdiction: 'Dubai, UAE',
      authorId: user.id,
      anonymous: true,
      createdAt: ago(10),
    },
  });
  await prisma.question.create({
    data: {
      title: 'Do I need a local partner to open a trading company?',
      body: 'I want to set up a small general trading company on the mainland. Do I still need a local sponsor/partner?',
      categoryId: cat.business,
      jurisdiction: 'Abu Dhabi, UAE',
      authorId: user.id,
      createdAt: ago(3),
    },
  });

  // ----- advertising -----
  await prisma.adCampaign.create({
    data: {
      advertiserId: advertiser.advertiserProfile!.id,
      name: 'Property section — November',
      objective: 'traffic',
      pricingType: 'cpc',
      bid: 3,
      dailyBudget: 100,
      startDate: ago(24),
      endDate: inDays(29),
      targetCategories: ['property'],
      targetEmirates: ['dubai'],
      targetLanguages: ['en'],
      placements: ['question_list_inline', 'question_page'],
      status: 'active',
      submittedAt: ago(31),
      reviewedById: admin.id,
      reviewedAt: ago(30),
      ads: {
        create: {
          businessName: 'Gulf Homes Real Estate',
          headline: 'Looking for a new home in Dubai?',
          text: 'Verified listings with transparent tenancy contracts.',
          linkUrl: 'https://example.com',
          cta: 'learn_more',
        },
      },
    },
  });

  console.log('Seeded demo data. Log in with user@demo.com / lawyer@demo.com / admin@demo.com / advertiser@demo.com (sign in with an email code — in dev the code is printed in the API terminal)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
