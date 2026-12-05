import type { Fact } from '../types'
import { f } from './a'

// Batch 5: one new, checked fact per topic. Topics already in the Vault (Pro) are not repeated here.
export const E_FACTS: Fact[] = [
  f('space', 'venus-hottest', `The Hottest Planet Is Not the Closest to the Sun`,
    `Venus is hotter than Mercury, even though Mercury is much nearer the Sun.`,
    `Venus is wrapped in a thick blanket of carbon dioxide that traps heat in a runaway greenhouse effect. Its surface averages about 465 degrees Celsius, hot enough to melt lead, by day and by night. Mercury has almost no atmosphere, so its sunlit side reaches about 430 degrees but its night side drops to around minus 180.`,
    `NASA Solar System Exploration — Venus and Mercury`),
  f('space', 'europa-ocean', `A Hidden Ocean Under the Ice of Europa`,
    `Jupiter's moon Europa is thought to hold about twice as much water as all of Earth's oceans.`,
    `Europa's icy shell is cracked and young-looking. Measurements by the Galileo spacecraft showed that the moon's magnetic field changes in a way that fits a salty ocean hidden underneath. NASA's Europa Clipper probe, launched in October 2024, is due to reach Jupiter in 2030 to study the ice and the water below it.`,
    `NASA — Europa Clipper mission; Galileo mission results`, 'theory'),

  f('science', 'petrichor', `The Smell of Rain Has Its Own Name`,
    `Petrichor is the earthy scent that rises when rain falls on dry ground, and noses are extremely good at spotting it.`,
    `Two Australian scientists, Isabel Bear and Richard Thomas, named it petrichor in 1964, from Greek words for stone and for the fluid in the veins of the gods. Part of the smell comes from geosmin, a chemical made by soil bacteria, which people can detect at only a few parts per trillion. In 2015 high-speed cameras showed raindrops trapping tiny bubbles that burst and fling scented droplets into the air.`,
    `Bear & Thomas (1964), Nature; Joung & Buie (2015), Nature Communications`),

  f('animals', 'hippo-sunscreen', `Hippos Make Their Own Sunscreen`,
    `A hippo's skin oozes a red-orange liquid that is often called "blood sweat", but it is neither.`,
    `The glands release a clear liquid that turns red-orange within minutes. It contains two pigments, hipposudoric acid and norhipposudoric acid. In 2004 Japanese researchers found that the pigments absorb light, including ultraviolet, and that the liquid also seems to slow the growth of bacteria. Hippos spend the day in water or shade, but their skin dries out quickly in the sun.`,
    `Saikawa et al. (2004), Nature`),
  f('animals', 'cuttlefish-patience', `Cuttlefish Passed a Marshmallow-Style Test`,
    `Offered a snack now or a better one later, most cuttlefish chose to wait.`,
    `In a 2021 experiment, common cuttlefish could eat a less-liked food straight away or wait for their favourite food to appear. Most of them waited, some for up to two minutes. The ones that waited longest also did better in a separate learning test, which hints that self-control and learning ability may go together in animals that are not vertebrates.`,
    `Schnell et al. (2021), Proceedings of the Royal Society B`),

  f('psychology', 'sunk-cost', `Why We Sit Through a Bad Film We Paid For`,
    `The sunk-cost fallacy makes us stick with something because of what we have already spent on it.`,
    `In a 1985 study by Hal Arkes and Catherine Blumer, people who paid full price for a season of theatre tickets went to more plays early in the season than people who had been given a discount. The money was gone either way. Good decisions look only at what happens next, not at what has already been spent.`,
    `Arkes & Blumer (1985), Organizational Behavior and Human Decision Processes`),

  f('history', 'mary-rose', `A Warship That Sank in 1545 and Rose Again in 1982`,
    `Henry VIII's flagship Mary Rose lay on the seabed for more than 400 years before it was raised.`,
    `The Mary Rose sank in the Solent on 19 July 1545 while sailing out to meet a French invasion fleet. Silt buried and protected part of the hull, and it was lifted from the seabed on 11 October 1982. Divers had already recovered thousands of objects, including longbows, tools, clothing and the bones of a ship's dog.`,
    `Mary Rose Museum; Encyclopaedia Britannica`),

  f('ancient', 'great-zimbabwe', `The Stone City of Great Zimbabwe`,
    `A medieval trading city in southern Africa was built with huge walls and no mortar.`,
    `Great Zimbabwe was the centre of a wealthy state from the 11th to the 15th century. Its Great Enclosure has granite walls up to about 11 metres high and roughly 250 metres around, built from blocks fitted together without mortar. The name is usually explained as "stone houses" in the Shona language, and the modern country is named after the site.`,
    `UNESCO World Heritage Centre — Great Zimbabwe National Monument`),

  f('geography', 'sahara-amazon-dust', `Dust From the Sahara Feeds the Amazon`,
    `Winds carry millions of tonnes of African dust across the Atlantic Ocean every year.`,
    `Using data from a NASA satellite, scientists estimated that about 180 million tonnes of dust leave the Sahara each year and about 28 million tonnes land in the Amazon basin. The dust contains phosphorus, a nutrient that heavy rain washes out of the Amazon's soil, so the dust helps to replace it.`,
    `Yu et al. (2015), Geophysical Research Letters; NASA Earth Observatory`),

  f('technology', 'eniac', `The First Giant Electronic Computer Filled a Room`,
    `ENIAC, unveiled in 1946, used about 18,000 vacuum tubes and weighed around 30 tons.`,
    `Built at the University of Pennsylvania for the US Army, ENIAC could perform thousands of calculations a second, far faster than any person with a mechanical calculator. There was no keyboard program: it was set up by plugging in cables and flipping switches. Its first programmers were six women, including Kay McNulty, Betty Jennings and Frances Bilas.`,
    `Penn Engineering — ENIAC; Computer History Museum`),

  f('ocean', 'daily-migration', `The Biggest Migration on Earth Happens Every Night`,
    `Every night, countless sea creatures swim up from the dark to feed near the surface.`,
    `By day, zooplankton, small fish and squid stay hundreds of metres down, hidden from predators. After sunset they swim up to feed, and they sink again before dawn. This is called diel vertical migration. It was first noticed in the 1940s, when ships' sonar picked up a "false sea floor" that rose and fell with the Sun. It was actually a dense layer of living animals.`,
    `NOAA Ocean Exploration; Woods Hole Oceanographic Institution`),

  f('mysteries', 'franklin-expedition', `The Lost Expedition Whose Ships Were Finally Found`,
    `In 1845 two Royal Navy ships vanished in the Arctic, and were found more than 160 years later.`,
    `Sir John Franklin sailed with HMS Erebus, HMS Terror and 129 men to search for the Northwest Passage. Both ships were trapped in ice near King William Island and no one survived. Inuit accounts guided the searchers: Erebus was found in 2014 and Terror in 2016. Exactly how the crews died, whether from cold, hunger or disease, is still debated.`,
    `Parks Canada; Royal Museums Greenwich`, 'uncertain'),

  f('weird', 'bubble-wrap', `Bubble Wrap Was Meant to Be Wallpaper`,
    `Two inventors tried to make textured wallpaper in 1957 and ended up with packaging.`,
    `Engineers Alfred Fielding and Marc Chavannes sealed two plastic shower curtains together so that they trapped air bubbles, hoping to sell the material as wallpaper. Nobody wanted it, but they founded the Sealed Air company in 1960 and found that the bubbles cushioned fragile goods on their journeys.`,
    `Sealed Air — Our history; Smithsonian Magazine`),

  f('spooky', 'resurrection-men', `The Grave Robbers Who Supplied the Doctors`,
    `In the 1700s and 1800s, "resurrection men" dug up fresh graves and sold the bodies to medical schools.`,
    `Medical students needed bodies to study, but the law allowed only a few, such as executed murderers. Gangs stole fresh corpses, and families hired guards or bought iron cages for graves. In Edinburgh in 1828, William Burke and William Hare went further and murdered 16 people to sell the bodies. The scandal helped lead to the Anatomy Act of 1832, which allowed unclaimed bodies to be used for teaching.`,
    `Royal College of Surgeons of Edinburgh; Encyclopaedia Britannica`, 'established', ['haunted-history']),
]
