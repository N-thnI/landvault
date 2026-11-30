// Fictional people, places and numbers. Used by tests and the dev-only spike page.
import type { FieldFormInput } from './contract';

export const TENANCY = `TENANCY AGREEMENT

THIS AGREEMENT is made this 3rd day of March 2026

BETWEEN

Chief Emeka Okafor of No. 14 Adeola Bright Street, Surulere, Lagos (hereinafter referred to as "the Landlord") of the one part

AND

Mrs. Folake Adeyemi-Bassey of Flat 3, 27 Palm Grove Road, Ikeja (hereinafter referred to as "the Tenant") of the other part.

Managing agent: Harbour Crest Properties Nig Ltd, RC 482913, 08031234567, lettings@harbourcrest.example
Landlord's account: 0123456789. Landlord's NIN: 12345678901. Tenant's phone: +234 803 765 4321.

1. PREMISES: The Landlord lets the bungalow at Plot 45, Block 7, Unity Estate, covered by Certificate of Occupancy No. LS/D/4471/2016 and Survey Plan No. OG/1123/2015/88, with beacons SC/4471 and PB 45.
2. TERM: Two years certain from 1 April 2026.
3. RENT: N2,400,000.00 per annum, payable in advance. A deposit of N300,000.00 is payable.
4. REPAIRS: The Tenant shall keep the interior in good repair. Mr. Okafor shall repair the roof.
5. SUBLETTING: The Tenant shall not assign or sublet without the consent of Chief Okafor.
6. TERMINATION: The Landlord may terminate this agreement at any time on seven days notice.
7. DISPUTES: Any dispute shall be referred to mediation in Lagos State.

SIGNED by the Landlord: Emeka Okafor
In the presence of: Mr. Danjuma Sani, 08099887766
SIGNED by the Tenant: Folake Adeyemi-Bassey
`;

/** Every identifying value in TENANCY. None may reach the cloud. */
export const TENANCY_SECRETS = [
  'Emeka', 'Okafor', 'Folake', 'Adeyemi', 'Bassey', 'Danjuma', 'Sani', 'Harbour Crest', 'harbourcrest', '482913',
  '08031234567', '803 765 4321', '08099887766', '0123456789', '12345678901', 'Adeola Bright', 'Palm Grove', 'Surulere',
  'Ikeja', 'Lagos', 'Plot 45', 'Unity Estate', 'LS/D/4471/2016', 'OG/1123/2015/88', 'SC/4471', 'PB 45',
];

export const SITE: FieldFormInput = {
  claimants: [
    { name: 'Chief Emeka Okafor', phone: '08031234567', plotSizeHa: 0.1, beacons: 'SC/1234, SC/1235', gps: '6.45123, 3.39456' },
    { name: 'Mrs Ngozi Balogun', phone: '08055550101', plotSizeHa: 0.4, beacons: 'PB 45', gps: '6.45200, 3.39500' },
    { name: 'Alhaji Musa Danladi', plotSizeHa: 0.25 },
  ],
  notes: `C1:
Cocoa: 40 mature
Oil palm 12 immature; plantain x 20 mature
Bungalow 120sqm
Mrs Balogun:
Cassava 0.2ha mature
Borehole x1
- cocoa 10 mature, 5 seedlings
C3:
Plantain 30
old shrine near Musa's fence, ask family
Beacon SC/9001
C9:
Cocoa 500 mature`,
};

export const SITE_SECRETS = [
  'Emeka', 'Okafor', 'Ngozi', 'Balogun', 'Musa', 'Danladi', '08031234567', '08055550101', 'SC/1234', 'SC/1235', 'PB 45',
  'SC/9001', '6.45123', '3.39456', '6.45200', '3.39500',
];
