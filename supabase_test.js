const url = "https://fukrunjxzvspfndwssgz.supabase.co";
const key = "sb_publishable_h8FSYRQ1I3EZDf6AcJiQ-g_ZgeVgraE";

fetch(`${url}/rest/v1/companies`, {
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`
  }
})
.then(res => res.json())
.then(data => {
  console.log("Connexion Supabase OK");
  console.log(data);
})
.catch(err => {
  console.error("Erreur Supabase:", err);
});