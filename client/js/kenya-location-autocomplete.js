"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const locationInput = document.getElementById("farmLocation");
    const locationOptions = document.getElementById(
        "farmLocationOptions"
    );

    if (!locationInput || !locationOptions) {
        return;
    }

    /*
     * Kenyan location suggestions.
     *
     * Each county includes its headquarters and/or
     * other towns and localities.
     *
     * Farmers can still enter any location manually.
     */

    const counties = {
        "Mombasa": [
            "Mombasa",
            "Likoni",
            "Kisauni",
            "Nyali",
            "Bamburi",
            "Changamwe"
        ],

        "Kwale": [
            "Kwale",
            "Ukunda",
            "Diani",
            "Kinango",
            "Lunga Lunga"
        ],

        "Kilifi": [
            "Kilifi",
            "Malindi",
            "Watamu",
            "Mtwapa",
            "Mariakani",
            "Kaloleni",
            "Ganze"
        ],

        "Tana River": [
            "Hola",
            "Garsen",
            "Bura",
            "Madogo"
        ],

        "Lamu": [
            "Lamu",
            "Mpeketoni",
            "Witu",
            "Hindi"
        ],

        "Taita Taveta": [
            "Mwatate",
            "Voi",
            "Taveta",
            "Wundanyi"
        ],

        "Garissa": [
            "Garissa",
            "Dadaab",
            "Modogashe",
            "Masalani"
        ],

        "Wajir": [
            "Wajir",
            "Habaswein",
            "Griftu",
            "Buna"
        ],

        "Mandera": [
            "Mandera",
            "El Wak",
            "Rhamu",
            "Takaba"
        ],

        "Marsabit": [
            "Marsabit",
            "Moyale",
            "Laisamis",
            "North Horr"
        ],

        "Isiolo": [
            "Isiolo",
            "Merti",
            "Garbatulla"
        ],

        "Meru": [
            "Meru",
            "Maua",
            "Nkubu",
            "Timau",
            "Mitunguu",
            "Mikinduri"
        ],

        "Tharaka-Nithi": [
            "Chuka",
            "Kathwana",
            "Marimanti",
            "Chogoria",
            "Maua"
        ],

        "Embu": [
            "Embu",
            "Runyenjes",
            "Siakago",
            "Manyatta"
        ],

        "Kitui": [
            "Kitui",
            "Mwingi",
            "Mutomo",
            "Kyuso",
            "Kabati"
        ],

        "Machakos": [
            "Machakos",
            "Athi River",
            "Mlolongo",
            "Kangundo",
            "Tala",
            "Kalama",
            "Masii"
        ],

        "Makueni": [
            "Wote",
            "Emali",
            "Mtito Andei",
            "Kibwezi",
            "Makindu"
        ],

        "Nyandarua": [
            "Ol Kalou",
            "Engineer",
            "Njabini",
            "Kinangop",
            "Ndaragwa"
        ],

        "Nyeri": [
            "Nyeri",
            "Karatina",
            "Othaya",
            "Mukurwe-ini",
            "Nanyuki Road"
        ],

        "Kirinyaga": [
            "Kerugoya",
            "Kutus",
            "Sagana",
            "Wanguru",
            "Kianyaga"
        ],

        "Murang'a": [
            "Murang'a",
            "Kenol",
            "Kangema",
            "Kandara",
            "Maragua",
            "Makuyu"
        ],

        "Kiambu": [
            "Kiambu",
            "Thika",
            "Ruiru",
            "Juja",
            "Kikuyu",
            "Limuru",
            "Kiambaa",
            "Githunguri",
            "Lari",
            "Karuri",
            "Ting'ang'a",
            "Gatundu",
            "Kiganjo"
        ],

        "Turkana": [
            "Lodwar",
            "Kakuma",
            "Lokichogio",
            "Lokitaung",
            "Kalokol"
        ],

        "West Pokot": [
            "Kapenguria",
            "Makutano",
            "Kacheliba",
            "Chepareria"
        ],

        "Samburu": [
            "Maralal",
            "Baragoi",
            "Archer's Post",
            "Wamba"
        ],

        "Trans Nzoia": [
            "Kitale",
            "Kiminini",
            "Endebess",
            "Saboti",
            "Maili Saba"
        ],

        "Uasin Gishu": [
            "Eldoret",
            "Burnt Forest",
            "Turbo",
            "Moiben",
            "Ziwa",
            "Soy"
        ],

        "Elgeyo-Marakwet": [
            "Iten",
            "Kapsowar",
            "Chepkorio",
            "Tambach"
        ],

        "Nandi": [
            "Kapsabet",
            "Nandi Hills",
            "Mosoriot",
            "Kabiyet",
            "Lessos"
        ],

        "Baringo": [
            "Kabarnet",
            "Eldama Ravine",
            "Marigat",
            "Mogotio",
            "Chemolingot"
        ],

        "Laikipia": [
            "Nanyuki",
            "Nyahururu",
            "Rumuruti",
            "Doldol",
            "Kinamba"
        ],

        "Nakuru": [
            "Nakuru",
            "Naivasha",
            "Gilgil",
            "Molo",
            "Njoro",
            "Subukia",
            "Rongai",
            "Bahati",
            "Mai Mahiu"
        ],

        "Narok": [
            "Narok",
            "Kilgoris",
            "Ololulunga",
            "Suswa",
            "Mau Narok"
        ],

        "Kajiado": [
            "Kajiado",
            "Kitengela",
            "Ngong",
            "Ongata Rongai",
            "Isinya",
            "Namanga",
            "Loitokitok",
            "Magadi"
        ],

        "Kericho": [
            "Kericho",
            "Litein",
            "Londiani",
            "Kipkelion",
            "Fort Ternan"
        ],

        "Bomet": [
            "Bomet",
            "Sotik",
            "Longisa",
            "Mulot",
            "Chebunyo"
        ],

        "Kakamega": [
            "Kakamega",
            "Mumias",
            "Butere",
            "Lugari",
            "Malava",
            "Shinyalu",
            "Likuyani"
        ],

        "Vihiga": [
            "Mbale",
            "Luanda",
            "Chavakali",
            "Majengo",
            "Hamisi"
        ],

        "Bungoma": [
            "Bungoma",
            "Webuye",
            "Kimilili",
            "Malaba",
            "Chwele",
            "Sirisia",
            "Tongaren"
        ],

        "Busia": [
            "Busia",
            "Malaba",
            "Nambale",
            "Port Victoria",
            "Funyula",
            "Budalangi"
        ],

        "Siaya": [
            "Siaya",
            "Bondo",
            "Ugunja",
            "Yala",
            "Usenge",
            "Alego"
        ],

        "Kisumu": [
            "Kisumu",
            "Ahero",
            "Muhoroni",
            "Maseno",
            "Kombewa",
            "Katito"
        ],

        "Homa Bay": [
            "Homa Bay",
            "Oyugis",
            "Kendu Bay",
            "Mbita",
            "Ndhiwa",
            "Rodi Kopany"
        ],

        "Migori": [
            "Migori",
            "Awendo",
            "Rongo",
            "Kehancha",
            "Isebania",
            "Macalder"
        ],

        "Kisii": [
            "Kisii",
            "Ogembo",
            "Suneka",
            "Keroka",
            "Nyamache"
        ],

        "Nyamira": [
            "Nyamira",
            "Keroka",
            "Nyansiongo",
            "Ekerenyo"
        ],

        "Nairobi": [
            "Nairobi CBD",
            "Westlands",
            "Kasarani",
            "Embakasi",
            "Kibera",
            "Karen",
            "Roysambu",
            "Ruiru Road",
            "Dagoretti",
            "Kangemi",
            "Dandora",
            "Umoja",
            "Buruburu",
            "South B",
            "South C",
            "Kileleshwa",
            "Kilimani",
            "Lang'ata"
        ]
    };

    /*
     * Additional local areas around Thika.
     *
     * These are included as separate suggestions so
     * that searching for "Thika" reveals nearby areas.
     */

    const thikaAreas = [
        "Thika, Kiambu County",
        "Makongeni, Thika, Kiambu County",
        "Landless, Thika, Kiambu County",
        "Kamenu, Thika, Kiambu County",
        "Ngoigwa, Thika, Kiambu County",
        "Gatuanyaga, Thika, Kiambu County",
        "Kiganjo, Thika, Kiambu County",
        "Section 9, Thika, Kiambu County",
        "Section 6, Thika, Kiambu County",
        "Pilot, Thika, Kiambu County",
        "Majengo, Thika, Kiambu County",
        "Blue Post, Thika, Kiambu County",
        "Garissa Road, Thika, Kiambu County",
        "Kisii Estate, Thika, Kiambu County",
        "Ananas Mall area, Thika, Kiambu County",
        "Witeithie, Juja, Kiambu County",
        "Juja, Kiambu County",
        "Ruiru, Kiambu County",
        "Kalimoni, Juja, Kiambu County",
        "Mang'u, Kiambu County",
        "Gatundu, Kiambu County",
        "Githunguri, Kiambu County",
        "Limuru, Kiambu County",
        "Kikuyu, Kiambu County",
        "Karuri, Kiambu County"
    ];

    /*
     * Build the complete suggestion list.
     */

    const allLocations = [];

    Object.entries(counties).forEach(([county, places]) => {
        places.forEach(place => {
            const suggestion = `${place}, ${county} County`;

            allLocations.push(suggestion);
        });
    });

    allLocations.push(...thikaAreas);

    /*
     * Remove duplicate suggestions.
     */

    const uniqueLocations = [
        ...new Set(
            allLocations.map(location => location.trim())
        )
    ].sort((a, b) => a.localeCompare(b));

    /*
     * County name matching.
     *
     * This allows a farmer to type a county name and
     * receive suggestions from that county.
     */

    function getCountyForQuery(query) {
        const normalizedQuery = query.toLowerCase();

        return Object.keys(counties).find(county =>
            county.toLowerCase() === normalizedQuery ||
            `${county} county`.toLowerCase() === normalizedQuery
        );
    }

    /*
     * Update suggestions while the farmer types.
     *
     * Matching works anywhere within a location name,
     * not only at the beginning of the suggestion.
     */

    function updateLocationSuggestions() {
        const query = locationInput.value.trim().toLowerCase();

        locationOptions.replaceChildren();

        if (!query) {
            return;
        }

        let matches = uniqueLocations.filter(location =>
            location.toLowerCase().includes(query)
        );

        /*
         * Typing "Thika" should also reveal local areas
         * whose names do not contain the word "Thika".
         */

        if (
            query.includes("thika") ||
            query.includes("makongeni") ||
            query.includes("landless") ||
            query.includes("kamenu") ||
            query.includes("ngoigwa") ||
            query.includes("gatuanyaga")
        ) {
            const localMatches = thikaAreas.filter(location =>
                location.toLowerCase().includes(query) ||
                query.includes("thika")
            );

            matches = [
                ...localMatches,
                ...matches
            ];
        }

        /*
         * If the input is a county name, prioritize
         * locations within that county.
         */

        const matchingCounty = getCountyForQuery(query);

        if (matchingCounty) {
            const countyMatches = uniqueLocations.filter(location =>
                location.toLowerCase().includes(
                    matchingCounty.toLowerCase()
                )
            );

            matches = [
                ...countyMatches,
                ...matches
            ];
        }

        /*
         * Remove duplicate matches and limit the number
         * of suggestions displayed.
         */

        matches = [
            ...new Set(matches)
        ].slice(0, 30);

        matches.forEach(location => {
            const option = document.createElement("option");

            option.value = location;

            locationOptions.appendChild(option);
        });
    }

    /*
     * Update the list as the farmer types or pastes text.
     */

    locationInput.addEventListener(
        "input",
        updateLocationSuggestions
    );

    locationInput.addEventListener(
        "focus",
        updateLocationSuggestions
    );

    /*
     * Do not prevent submission of manually entered
     * locations. The farmer may enter any location,
     * including one that is not in the suggestions.
     */

    console.info(
        "SmartAgri Kenyan location suggestions initialized."
    );
});