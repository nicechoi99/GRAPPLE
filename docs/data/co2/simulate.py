"""Gas synthesis loop for CO2 thermochemical conversion, solved with IDAES and Pyomo. All equations are solved at the same time, with the recycle closed.

CO2 -> K101 (stages, intercooled) -+
H2 or CH4 -> K102 -----------------+-> M101 -> H101 -> R101 -> E201 + V201 -> vapour -> G301 -> purge
                                       ^                          |                      |  +-> product (gas)
                                       +---------- K201 <---------|----------------------+
                                                                  +-> condensate -> product (liquid), residue

Unit names in the web app and the graph: K101 there is both feed compressors here (K101, K102), K102 is K201, E101 is H101, E102 is E201, F101 is V201,
G101 or C101 is G301.

Inputs (all required, a missing value stops the run and is never filled in):
  feed_co2_kg_h       CO2 make-up
  reactant            "H2" or "CH4" (reverse water gas shift and dry reforming differ only in this)
  ratio_reactant_co2  mol reactant per mol CO2 at the REACTOR INLET; the reactant make-up is solved to hold it
  T_C, P_bar          reactor temperature (isothermal) and inlet pressure
  conversion_co2      single pass of CO2 and reactant only, share of the CO2 entering the reactor
  selectivity         {product: share of the converted CO2 carbon}, sum 1, as measured in a single pass of CO2 and reactant only (a catalyst paper)
  T_sep_C             condenser temperature
  purge_fraction      share of the gas left after product recovery
  product_recovery    share of the main product recovered from the gas and from the condensate
Routes: methanol, ethanol, methane, CO, DME, light olefins, liquid hydrocarbons, aromatics (H2) and dry reforming (CH4). Formic acid is refused, see REFUSED.
Notes: C2H5OH and "aromatics" (one lumped species). Ethanol is treated like methanol (recovered from the condensate, soluble in the water phase), aromatics like C5plus (recovered from the oil phase).
Properties: Peng-Robinson for gas and liquid, ideal-gas heat capacities in the NIST (Shomate) form, enthalpies from formation enthalpies.
Before IDAES a short numpy calculation (the same equations, written independently) closes the recycle, finds which liquids exist and
compares the request with chemical equilibrium. It also gives IDAES its starting point; the difference between the two is reported.

By-product CO and CH4 in the recycle (with their selectivity kept fixed they would build up far beyond equilibrium):
  Both are made by a reversible reaction of CO2 and H2. With Q/K at the reactor outlet, y1 in the single pass and y in the loop, the amount made for each
  CO2 entering is  single-pass amount * (1 - y) / (1 - y1): the rate falls with the driving force. By-product that comes back slows its own formation, and none
  can pass equilibrium. Where the single pass is already at or slightly beyond equilibrium (within TOL) y = y1 is held instead. Far beyond, the request is refused.
  All other products keep their single-pass amount for each CO2 entering. So conversion_co2 is the single-pass value, and the conversion in the loop is lower by the
  by-product that is no longer made (conversion_in_loop, selectivity_in_loop). HOLD_CONVERSION = True keeps the conversion instead and gives that part to the other products.
  Against a published methanol rate law in the same loop (18 conditions, comparison not in this release) CO/CO2 at the inlet is 1.1 times the rate law with this rule,
  0.4 times with the conversion held, 0.1 times with Q/K held and 11 times with the selectivity held; the conversion is 0.75 times, or 1.6 times when held.

Simplifications and the direction in which each moves the result:
  reactor isothermal, gas phase      an adiabatic bed gets hotter (exothermic) or colder (reforming), so its equilibrium conversion is lower
  no feed-effluent heat exchange     heat_kW and cooling_kW are gross duties, both higher than in a heat-integrated plant
  product recovery is a stated split energy, solvent and impurities of the distillation, membrane or absorber are missing: real utility use is higher
  dissolved gas is not recovered     a let-down flash with recompression would return it: yield is slightly low, most for DME and methanol
  other products at their single-pass rate   returned CO is also a feed for them, more so on iron than on copper: true conversion is higher and the recycle smaller
  other products keep their ratios   recycled olefins, methanol vapour or DME do not react further: heavier products are slightly low
  C5plus is n-octane, C4H8 1-butene  a heavier or more olefinic cut needs less H2 (17 H per 8 C here) and condenses more completely
  aromatics is p-xylene              published products on H-ZSM-5 are mostly C9 and C10 rings with xylenes next and little toluene (10.1038/s41467-018-05880-4), so C8 is nearer than C7;
                                     the real cut condenses more completely and needs up to 3 % more H2 per carbon (C10H14 2.70, C8H10 2.63)
  hydrocarbons and water immiscible  real mutual solubility is below 0.1 %
  pair constants only for CO2, H2O, CH3OH, others 0   ethanol leaves with the gas too easily (no sourced constant for ethanol with water or CO2); dissolved H2, CO, CH4 and the DME split between gas and liquid are the least certain numbers
  loop pressure drop 5 %             recycle power is proportional to it
run:  python simulate_co2.py < input.json      (a file downloaded from the page already holds its inputs: python file.py)
"""
import json, math, sys, time

INPUT = None
LIMIT = {"feed_co2_kg_h": (1, 1e6), "ratio_reactant_co2": (.1, 20), "T_C": (100, 1000), "P_bar": (1, 200), "conversion_co2": (.001, 1), "T_sep_C": (5, 80), "purge_fraction": (0, 1), "product_recovery": (.01, 1)}
NEED = (*LIMIT, "reactant", "selectivity")
R, T0 = 8.31446262, 298.15
ATOM = (12.011, 1.008, 15.999)                                                 # C, H, O, g/mol
FIXED = dict(T_feed_C=25., P_co2_bar=1.01325, P_reactant_bar=30., T_intercool_C=38., efficiency=.75, stage_ratio=3., pressure_drop=.05)
# reactant arrives at 30 bar (pressurised electrolyser or pipeline). 75 %, 38 C, 30 bar and the 5 % drop follow the methanol plant of 10.1016/j.apenergy.2015.07.067
HOLD_CONVERSION = False                                                        # how the by-product that is no longer made in the loop is accounted for, see the text at the top
MAX_RECYCLE = 100.                                                             # mol recycle per mol make-up; above it the loop has no practical steady state
TOL = .7                                                                       # ln(Q/K) per carbon, about 3 kJ/mol at 500 K = uncertainty of the formation enthalpies. Above: refused, 0 to 0.7: warning

# (C, H, O), Tc K, Pc bar, acentric factor, Shomate A B C D E F G H (cp J/mol K with t = T/1000; H = formation enthalpy, kJ/mol; entropy at 1 bar)
SPECIES = {
    "CO2": ((1, 0, 2), 304.1, 73.8, .239, (24.99735, 55.18696, -33.69137, 7.948387, -.136638, -403.6075, 228.2431, -393.5224)),
    "H2": ((0, 2, 0), 33.2, 13., -.218, (33.066178, -11.363417, 11.432816, -2.772874, -.158558, -9.980797, 172.707974, 0.)),
    "CO": ((1, 0, 1), 132.9, 35., .066, (25.56759, 6.09613, 4.054656, -2.671301, .131021, -118.0089, 227.3665, -110.5271)),
    "CH4": ((1, 4, 0), 190.4, 46., .011, (-.703029, 108.4773, -42.52157, 5.862788, .678565, -76.84376, 158.7163, -74.8731)),
    "H2O": ((0, 2, 1), 647.3, 221.2, .344, (30.092, 6.832514, 6.793435, -2.53448, .082139, -250.881, 223.3967, -241.8264)),
    "CH3OH": ((1, 4, 1), 512.6, 80.9, .556, (20.9718, 72.4577, 23.3509, -27.2784, 0., -210.6257, 242.7791, -201.0)),
    "DME": ((2, 6, 1), 401., 54., .2, (21.4338, 157.291, -28.1977, -13.8598, 0., -197.2051, 247.8177, -184.1)),
    "C2H4": ((2, 4, 0), 282.4, 50.5, .089, (5.1472, 145.2488, -66.3092, 9.7707, 0., 45.046, 185.1039, 52.47)),
    "C3H6": ((3, 6, 0), 365., 46.2, .144, (4.6096, 230.4459, -107.264, 16.6219, 0., 9.7079, 208.1916, 20.41)),
    "C4H8": ((4, 8, 0), 419.5, 40.2, .191, (-1.5814, 342.7275, -181.489, 36.3286, 0., -13.86, 211.5477, -.63)),
    "C2H6": ((2, 6, 0), 305.4, 48.8, .099, (8.0907, 160.5944, -37.9772, -8.1892, 0., -93.1984, 192.8701, -84.)),
    "C3H8": ((3, 8, 0), 369.8, 42.5, .153, (-2.4355, 294.8941, -142.3693, 24.4791, 0., -115.8715, 185.5416, -104.7)),
    "C5plus": ((8, 18, 0), 568.9, 24.9, .398, (-10.9466, 778.4737, -398.0728, 61.809, 0., -236.6422, 238.8579, -208.7)),
    "C2H5OH": ((2, 6, 1), 514., 61.37, .645, (5.1162, 234.3422, -116.3348, 19.4226, 0.0, -245.6517, 221.9114, -234.7)),
    "aromatics": ((8, 10, 0), 616.2, 35.11, .322, (-37.4341, 661.4756, -409.5062, 96.6408, 0.0, 3.0874, 127.0073, 17.9)),
}
KIJ = {("CO2", "H2O"): .12, ("CO2", "CH3OH"): .023, ("CH3OH", "H2O"): -.0778}
SOURCE = {
    "CO2, H2, CO, CH4, H2O": "NIST WebBook Shomate constants (Chase 1998), critical constants Reid 1987; both as distributed with IDAES in natural_gas_PR.py",
    "CH3OH, DME, C2H4, C3H6, C4H8, C2H6, C3H8, C5plus (n-octane)": "cp fitted here to the NIST WebBook gas tables (TRC 1997, Chao 1986, Gurvich 1989, Chao 1973, Scott 1974), 298 to 1000 K, largest deviation 0.61 %; formation enthalpy NIST WebBook",
    "formation enthalpy of CH3OH": "-201.0 kJ/mol. NIST prints only an average, -205 +- 10; its combustion enthalpy (-763.68) gives -201.5 and the NASA polynomial -200.9",
    "entropy": "NASA polynomials (Cantera nasa_gas.yaml) for CH3OH, DME, C3H6; C4H8 likewise; NIST for C2H4 and n-octane; Reid as distributed with IDAES for C2H6, C3H8",
    "critical constants": "NIST WebBook averages for DME, C4H8, n-octane; Reid 1987 for the others. Acentric factors of DME, C4H8 and n-octane are textbook values without a page, checked only by the boiling points in the self-test",
    "pair constants": "CO2-H2O 0.12, CO2-CH3OH 0.023, CH3OH-H2O -0.0778, taken over from 8.Examples/2.Methanol, not verified against data",
    "C2H5OH": "cp fitted here to the NIST WebBook gas table (TRC 1997), 298 to 1000 K, largest deviation 0.32 %; formation enthalpy -234.7 kJ/mol NIST WebBook (Chao and Rossini 1965; its average is -234 +- 2, ATcT 1.112 gives -234.57); entropy NASA polynomial (Cantera nasa_gas.yaml)",
    "aromatics (p-xylene)": "cp fitted here to the NIST WebBook gas table (Chao 1986), 298 to 1000 K, largest deviation 0.25 %; formation enthalpy 17.9 kJ/mol NIST WebBook (Prosen 1946); entropy 352.18 J/mol K Yaws as distributed in the open package chemicals. Check: liquid entropy 247.15 and vapour pressure of the NIST WebBook with the vaporisation enthalpy 42.4 kJ/mol (CRC) give 352.4; the Burcat polynomial gives 337.7 and was not used",
    "critical constants of C2H5OH, aromatics": "critical constants IUPAC, acentric factors Yaws, both as distributed in the open package chemicals (github.com/CalebBell/chemicals). The NIST WebBook averages (514 K, 63 bar; 617 K, 35 bar) agree within their uncertainty, its Antoine equations give acentric factors 0.643 and 0.322",
    "pair constants of C2H5OH, aromatics": "0: no value with a readable source was found",
}
MAIN = {"methanol": ("CH3OH",), "DME": ("DME",), "methane": ("CH4",), "carbon monoxide": ("CO",), "light olefins": ("C2H4", "C3H6", "C4H8"), "liquid hydrocarbons": ("C5plus",), "ethanol": ("C2H5OH",), "aromatics": ("aromatics",)}
FROM_GAS = ("DME", "methane", "carbon monoxide", "light olefins", "syngas")    # products that need a recovery step on the gas
HEAVY = ("C2H4", "C3H6", "C4H8", "C2H6", "C3H8", "C5plus", "aromatics")        # not in the water phase
REFUSED = {"HCOOH": "formic acid: gas-phase CO2 + H2 -> HCOOH has a positive Gibbs energy, and the known processes work only because an amine or base binds the acid in the liquid. "
                    "That adduct, its formation enthalpy and its phase equilibrium are not in this property model (nor is the dimer in the vapour), so any number would be meaningless"}


class Stop(ValueError):
    """the request is understood but cannot be answered honestly"""


def missing(d):
    return [k for k in NEED if d.get(k) is None]


def clean(d):
    """accept only known names and types from outside"""
    if not isinstance(d, dict) or set(d) - set(NEED):
        raise ValueError("unknown input" + (": " + ", ".join(sorted(map(str, set(d) - set(NEED)))) if isinstance(d, dict) else ""))
    return d


def check(d):
    num = lambda x, a, b: isinstance(x, (int, float)) and not isinstance(x, bool) and a <= x <= b      # noqa: E731  also refuses nan
    for k, (a, b) in LIMIT.items():
        if not num(d[k], a, b):
            raise ValueError(f"{k} = {d[k]!r}, allowed {a} to {b}")
    if d["reactant"] not in ("H2", "CH4"):
        raise ValueError(f"reactant = {d['reactant']!r}, allowed H2 or CH4")
    s = d["selectivity"]
    if not isinstance(s, dict) or not s or not all(num(v, 0, 1) for v in s.values()):
        raise ValueError("selectivity must give a number from 0 to 1 for each product")
    bad = set(s) - (set(SPECIES) - {"CO2", "H2", "H2O"}) - set(REFUSED)
    if bad:
        raise ValueError("not a product of this model: " + ", ".join(sorted(map(str, bad))))
    if abs(sum(s.values()) - 1) > 1e-3:
        raise ValueError(f"selectivity adds up to {sum(s.values()):.4f}, not 1")
    if d["T_sep_C"] >= d["T_C"]:
        raise ValueError("T_sep_C must be below T_C")


def reactions(d):
    """[(product, carbon atoms, share of converted CO2, stoichiometry per mol product)], and the name of the main product group"""
    s = {k: v / sum(d["selectivity"].values()) for k, v in d["selectivity"].items() if v > 0}         # rounding within 0.001 removed
    for k in s:
        if k in REFUSED:
            raise Stop(REFUSED[k])
    if d["reactant"] == "CH4":
        if set(s) != {"CO"}:
            raise Stop("with CH4 only dry reforming to CO and H2 is modelled; the carbon of other products could come from CH4 or from CO2 and the inputs do not say which")
        return [("CO", 1, 1., {"CO2": -1, "CH4": -1, "CO": 2, "H2": 2})], "syngas"
    out = []
    for k, v in s.items():
        c, h, o = SPECIES[k][0]
        out.append((k, c, v, {"CO2": -c, "H2": -(2 * c - o + h / 2), k: 1, "H2O": 2 * c - o}))
    share = {g: sum(s.get(k, 0) for k in m) for g, m in MAIN.items()}
    main = max(share, key=share.get)
    if share[main] == 0:
        raise Stop("no main product: ethane and propane are modelled only as by-products")
    return out, main


# ---------------------------------------------------------------- numpy calculation: Peng-Robinson, flash, equilibrium, recycle
class Mix:
    def __init__(self, names):
        import numpy as np
        self.np, self.names, self.i = np, list(names), {k: j for j, k in enumerate(names)}
        c = [SPECIES[k] for k in names]
        self.atoms = np.array([x[0] for x in c], float)
        self.MW = self.atoms @ np.array(ATOM)
        self.Tc, self.Pc, self.w = (np.array([x[j] for x in c], float) for j in (1, 2, 3))
        self.sh = np.array([x[4] for x in c]).T
        self.b = .0778 * R * self.Tc / (self.Pc * 1e5)
        self.k = np.array([[KIJ.get((a, b), KIJ.get((b, a), 0.)) for b in names] for a in names])

    def n(self, d):
        return self.np.array([d.get(k, 0.) for k in self.names], float)

    def ideal(self, T):
        """ideal-gas enthalpy (J/mol, formation basis) and entropy (J/mol K, 1 bar)"""
        t, (A, B, C, D, E, F, G, _) = T / 1000, self.sh
        return 1e3 * (A * t + B * t**2 / 2 + C * t**3 / 3 + D * t**4 / 4 - E / t + F), A * math.log(t) + B * t + C * t**2 / 2 + D * t**3 / 3 - E / (2 * t**2) + G

    def pr(self, x, T, P, liquid=False):
        """ln(phi), residual enthalpy (J/mol), residual entropy (J/mol K); P in bar"""
        np = self.np
        m = .37464 + 1.54226 * self.w - .26992 * self.w**2
        rac = np.sqrt(.45724 * (R * self.Tc)**2 / (self.Pc * 1e5))
        ra, dr = rac * (1 + m * (1 - np.sqrt(T / self.Tc))), -rac * m / (2 * np.sqrt(T * self.Tc))
        sa = (np.outer(ra, ra) * (1 - self.k)) @ x
        a, b, da = x @ sa, x @ self.b, 2 * x @ (np.outer(dr, ra) * (1 - self.k)) @ x
        A, B = a * P * 1e5 / (R * T)**2, b * P * 1e5 / (R * T)
        z = np.roots([1, B - 1, A - 3 * B * B - 2 * B, B**3 + B * B - A * B])
        z = z[abs(z.imag) < 1e-9].real
        z = z[z > B]
        Z = z.min() if liquid else z.max()
        q = math.log((Z + (1 + math.sqrt(2)) * B) / (Z + (1 - math.sqrt(2)) * B)) / math.sqrt(8)
        return self.b / b * (Z - 1) - math.log(Z - B) - q * A / B * (2 * sa / a - self.b / b), R * T * (Z - 1) + (T * da - a) / b * q, R * math.log(Z - B) + da / b * q

    def H(self, n, T, P, liquid=False):
        """enthalpy flow, W for mol/s"""
        return n @ self.ideal(T)[0] + n.sum() * self.pr(n / n.sum(), T, P, liquid)[1] if n.sum() > 0 else 0.

    def flash(self, n, T, P):
        """{phase: mol/s}. Gas, a water phase without C2+ hydrocarbons and, if there are any, an oil phase without water. Only existing phases are returned"""
        np = self.np
        z = n / n.sum()
        heavy = np.array([k in HEAVY for k in self.names])
        water = np.array([k == "H2O" for k in self.names])
        names = ["vapour", "liquid"] + (["organic"] if z[heavy].sum() > 0 else [])
        ban = [0 * water > 0, heavy, water][:len(names)]
        wil = np.log(self.Pc / P) + 5.373 * (1 + self.w) * (1 - self.Tc / T)
        lnp = [0 * z] + [wil.copy() for _ in names[1:]]
        beta = np.full(len(names), 1 / len(names))
        for _ in range(500):
            e = np.array([np.where(q, 0., np.exp(-np.clip(p, -300, 300))) for p, q in zip(lnp, ban)])
            beta = self.amounts(z, e, beta)
            x = z / (beta @ e) * e
            new = [self.pr(y / y.sum(), T, P, j > 0)[0] for j, y in enumerate(x)]
            err = max(abs(np.where(q | (z == 0), 0, a - b)).max() for a, b, q in zip(new, lnp, ban))
            lnp = new
            if err < 1e-10:
                break
        y = x[0] / x[0].sum()
        liquid = {k: b * n.sum() * q for k, b, q in zip(names[1:], beta[1:], x[1:]) if b > 1e-9 and abs(q / q.sum() - y).max() > 1e-3}      # a trial phase equal to the gas is not a phase
        return {"vapour": n - sum(liquid.values()), **liquid}

    def amounts(self, z, e, beta):
        """phase amounts at fixed fugacity coefficients: minimum of a convex function (Michelsen), Newton steps, amounts not below zero"""
        np = self.np
        on = np.ones(len(beta), bool)
        beta = np.maximum(beta, 1e-3)
        for _ in range(200):
            E = beta @ e
            g = 1 - e @ (z / E)
            H = (e * (z / E**2)) @ e.T
            s = np.zeros(len(beta))
            s[on] = -np.linalg.lstsq(H[np.ix_(on, on)], g[on], rcond=1e-14)[0]
            cut = min([1.] + [-beta[j] / s[j] for j in range(len(s)) if s[j] < 0 and beta[j] + s[j] < 0])
            beta = np.maximum(beta + cut * s, 0.)
            if cut < 1:
                on &= beta > 1e-14
                beta[~on] = 0.
            elif abs(s).max() < 1e-13:
                back = ~on & (g < -1e-10)
                if not back.any():
                    break
                on |= back
                beta[back] = 1e-6
        return beta

    def lnQK(self, n, T, P, nu):
        """ln(Q/K) of one gas reaction: 0 at equilibrium, above 0 beyond it"""
        np = self.np
        x = np.maximum(n / n.sum(), 1e-30)
        H, S = self.ideal(T)
        return float(nu @ (np.log(x * P) + self.pr(x / x.sum(), T, P)[0] + (H - T * S) / (R * T)))

    def equilibrium(self, n, T, P):
        """Gibbs minimum of the gas over all species of the mixture at constant C, H, O (Gordon-McBride iteration)"""
        np = self.np
        H, S = self.ideal(T)
        A, b = self.atoms, n @ self.atoms
        y, lnp = np.full(len(n), n.sum() / len(n)), 0 * n
        N = y.sum()
        for it in range(600):
            mu = (H - T * S) / (R * T) + np.log(y / N * P) + lnp
            top = np.c_[(A.T * y) @ A, A.T @ y]
            M = np.r_[top, [np.r_[A.T @ y, y.sum() - N]]]
            s = np.linalg.lstsq(M, np.r_[b - y @ A + (y * mu) @ A, N - y.sum() + y @ mu], rcond=1e-15)[0]
            dy = s[-1] + A @ s[:-1] - mu
            f = min(1., 2 / max(abs(s[-1]) * 5, abs(dy).max(), 1e-12))
            y, N = np.maximum(y * np.exp(f * dy), 1e-200), N * math.exp(f * s[-1])
            old, lnp = lnp, self.pr(y / y.sum(), T, P)[0]
            if f == 1 and abs(dy * y).max() < 1e-12 * N and abs(lnp - old).max() < 1e-11:
                return y
        raise RuntimeError("equilibrium did not converge")


def single_pass(d, M, rx):
    """{product: ln(Q/K) per mol of product} at the outlet of one pass with only CO2 and the reactant at the inlet, the condition the selectivity was measured at"""
    n = M.n({"CO2": 1., d["reactant"]: d["ratio_reactant_co2"]})
    out = n + min(d["conversion_co2"], 1 - 1e-6) * sum(s / c * M.n(st) for _, c, s, st in rx)
    if out[M.i[d["reactant"]]] <= 1e-6 * d["ratio_reactant_co2"]:
        need = d["ratio_reactant_co2"] - out[M.i[d["reactant"]]]
        raise Stop(f"the requested conversion and products need {need:.3f} mol {d['reactant']} per mol CO2, more than the {d['ratio_reactant_co2']:g} at the reactor inlet")
    return {k: M.lnQK(out, d["T_C"] + 273.15, d["P_bar"], M.n(st)) for k, _, _, st in rx}


def loop(d, M, rx, main, most=300):
    """closed recycle for 1 mol/s of CO2 make-up. For given vapour shares and by-product amounts every flow follows directly, so only those are iterated"""
    from scipy.optimize import brentq
    np = M.np
    P, Ts = d["P_bar"], d["T_sep_C"] + 273.15
    Ps = P * (1 - FIXED["pressure_drop"])
    X, w, r = min(d["conversion_co2"], 1 - 1e-6), min(d["purge_fraction"], 1 - 1e-6), min(d["product_recovery"], 1 - 1e-6)      # 1 becomes 1 - 1e-6 so that no flow is exactly zero
    a, b, ratio = M.i["CO2"], M.i[d["reactant"]], d["ratio_reactant_co2"]
    prod = ("CO", "H2") if main == "syngas" else MAIN[main]
    ln1 = single_pass(d, M, rx)
    back1 = [k for k, *_ in rx if k in ("CO", "CH4") and k not in prod]         # by-products whose amount follows the driving force
    st, s1 = {k: M.n(q) for k, _, _, q in rx}, {k: s for k, _, s, _ in rx}
    rest = 1 - sum(s1[k] for k in back1)
    fixed = sum(s / c * st[k] for k, c, s, _ in rx if k not in back1) / rest    # change per mol of CO2 converted to the other products
    others = lambda xi: X - sum(xi.values()) if HOLD_CONVERSION else X * rest   # noqa: E731  mol of CO2 converted to them per mol entering
    xi = {k: X * s1[k] for k in back1}                                          # mol made per mol of CO2 entering the reactor, never below 0: at steady state only what leaves is made
    take = M.n({k: r for k in prod}) if main in FROM_GAS else 0 * fixed            # share of the vapour taken as product
    v = np.where(np.isin(M.names, ("H2O", "CH3OH", "C5plus", "C2H5OH", "aromatics")), .1, .999)
    move, step, err, t0 = 0 * v, 0 * v + 1., 1., time.monotonic()
    for it in range(most):
        back = v * (1 - take) * (1 - w)
        other = [j for j in range(len(v)) if j not in (a, b)]                    # CO2 and the reactant leave by reaction, everything else needs a way out
        if 1 - back[other].max() < 1e-9:
            k = other[int(back[other].argmax())]
            raise Stop(f"no steady state: {M.names[k]} has no way out of the loop (purge {w:g}); raise purge_fraction")

        def flows(xi):
            nu = sum((xi[k] * st[k] for k in back1), others(xi) * fixed)
            nc = 1 / (1 - back[a] * (1 + nu[a]))
            n = 0 * nu
            n[other] = (back * nu)[other] * nc / (1 - back[other])
            n[a], n[b] = nc, ratio * nc
            return nu, n, n + nu * nc

        def off(x, k):
            y = M.lnQK(np.maximum(flows({**xi, k: x})[2], 0), d["T_C"] + 273.15, P, st[k])
            return y - ln1[k] if ln1[k] >= 0 else -math.expm1(ln1[k]) * x + X * s1[k] * math.expm1(min(y, 50.))
        old = dict(xi)
        for k in back1:
            top = (X if HOLD_CONVERSION else 1 - X * rest) - sum(xi[j] for j in back1 if j != k)
            if not off(0., k) < 0 < off(top, k):
                raise Stop(f"the other products alone use up the {d['reactant']} at the reactor inlet; raise ratio_reactant_co2 or lower conversion_co2")
            xi[k] = brentq(off, 0., top, args=(k,), xtol=1e-15, rtol=1e-14)
        nu, n, out = flows(xi)
        if out[b] <= 1e-6 * n[b]:
            raise Stop(f"the requested conversion and products need {-nu[b]:.3f} mol {d['reactant']} per mol CO2, more than the {ratio:g} at the reactor inlet")
        try:
            ph = M.flash(out, Ts, Ps)
        except np.linalg.LinAlgError:
            break
        new = ph["vapour"] / out
        err = max([abs(new - v).max()] + [abs(xi[k] - old[k]) for k in back1])
        step = np.where((new - v) * move < 0, step / 2, np.minimum(step * 1.3, 1.)) if it > 14 else step          # a share that swings, because a phase comes and goes, gets smaller steps
        move = new - v
        v = v + step * move
        if err < 1e-11 or time.monotonic() - t0 > 10 or (it > 30 and (back * out).sum() > 3 * MAX_RECYCLE * (n - back * out).sum()):
            break
    lost = Stop("the recycle calculation did not settle; this is a numerical limit of the program and says nothing about the chemistry")
    if not err < 1:
        raise lost
    rec = back * out
    make = n - rec
    q = rec.sum() / make.sum()
    if q > MAX_RECYCLE:
        k = max((j for j in range(len(v)) if M.names[j] not in ("CO2", d["reactant"])), key=lambda j: rec[j])
        raise Stop(f"no practical steady state: the recycle would be {q:.0f} times the make-up" + (f", because {M.names[k]} builds up ({100 * rec[k] / rec.sum():.0f} % of it)" if rec[k] > .3 * rec.sum() else "") + "; raise purge_fraction or conversion_co2")
    if err >= 1e-11:
        raise lost
    return dict(inlet=n, outlet=out, phases=ph, recycle=rec, makeup=make, take=take, nu=nu, purge=w * (1 - take) * ph["vapour"], X=-nu[a], X1=X, w=w, r=r, prod=prod, ratio=q,
                rx=[(k, c, (xi[k] if k in back1 else s / rest * others(xi)) / -nu[a], q) for k, c, s, q in rx], ln1=ln1, back1=back1, rest=rest)


def compare(d, M, rx, L, quick=False):
    """the request against chemical equilibrium at the reactor inlet composition, temperature and pressure"""
    from scipy.optimize import brentq
    T, P, n, a = d["T_C"] + 273.15, d["P_bar"], L["inlet"], M.i["CO2"]
    drive = lambda q: {k: M.lnQK(q, T, P, M.n(st)) / c for k, c, _, st in rx}                          # noqa: E731
    if quick:
        return max(drive(L["outlet"]).values())
    at = lambda x: n + L["nu"] / L["X"] * x * n[a]                                                      # noqa: E731  outlet at another conversion, same product split
    worst = lambda x: max(drive(at(x)).values())                                                       # noqa: E731
    top = min(1., n[M.i[d["reactant"]]] / n[a] / (-L["nu"][M.i[d["reactant"]]] / L["X"])) * (1 - 1e-9)
    same = 0. if worst(1e-9) > 0 else top if worst(top) < 0 else brentq(lambda x: worst(x), 1e-9, top, xtol=1e-10)
    E = M if "H2O" in M.i else Mix([*M.names, "H2O"])                         # water belongs to the free equilibrium of dry reforming
    eq = E.equilibrium(E.n(dict(zip(M.names, n))), T, P)
    lim = drive(L["outlet"])
    k = max(lim, key=lim.get)
    return dict(conversion_same_products=float(same), conversion_free_products=float(1 - eq[a] / n[a]), composition=dict(zip(E.names, map(float, eq / eq.sum()))), requested=float(L["X"]), ln_Q_over_K_per_carbon=lim, limiting_product=k,
                meaning="conversion_same_products: highest single-pass conversion with the requested product split. conversion_free_products: Gibbs minimum over the species in the loop, solid carbon excluded")


def possible(d, M, rx, main, k):
    """what would make the refused request possible, one change at a time: the smallest purge, or the largest share of the product k that is beyond equilibrium"""
    def fits(e):
        try:
            L = loop(e, M, reactions(e)[0], main, most=60)                     # a trial that does not settle quickly counts as not possible
            return max(L["ln1"].values()) <= 0 and compare(e, M, L["rx"], L, quick=True) <= 0
        except Stop:
            return False

    def edge(make, bad, good):
        if not fits(make(good)):
            return None
        while abs(bad - good) > .02 * abs(good):
            mid = (bad + good) / 2
            bad, good = (bad, mid) if fits(make(mid)) else (mid, good)
        return good
    s = d["selectivity"]
    less = lambda x: dict(d, selectivity={c: x if c == k else v * (1 - x) / (1 - s[k]) for c, v in s.items()})      # noqa: E731
    return {"purge_fraction_min": edge(lambda w: dict(d, purge_fraction=w), d["purge_fraction"], 1.), f"selectivity_{k}_max": edge(less, s[k], 1e-4) if k not in MAIN.get(main, ("CO",)) and s[k] < 1 else None}


def heat_298(rx):
    """heat of reaction at 298.15 K, kJ per mol CO2 converted, from formation enthalpies"""
    return sum(s / c * sum(v * SPECIES[k][4][7] for k, v in st.items()) for _, c, s, st in rx)


# ---------------------------------------------------------------- IDAES flowsheet
def flowsheet(d, M, rx, L):
    import pyomo.environ as pyo
    from idaes.core import Component, FlowsheetBlock, LiquidPhase, VaporPhase
    from idaes.core.solvers import get_solver
    from idaes.models.properties.modular_properties.base.generic_property import GenericParameterBlock
    from idaes.models.properties.modular_properties.base.generic_reaction import GenericReactionParameterBlock
    from idaes.models.properties.modular_properties.eos.ceos import Cubic, CubicType
    from idaes.models.properties.modular_properties.pure import NIST
    from idaes.models.properties.modular_properties.reactions.dh_rxn import constant_dh_rxn
    from idaes.models.properties.modular_properties.state_definitions import FpcTP
    from idaes.models.unit_models import Heater, Mixer, MomentumMixingType, PressureChanger, StoichiometricReactor
    from idaes.models.unit_models.pressure_changer import ThermodynamicAssumption as TA
    from pyomo.common.collections import ComponentMap
    from pyomo.network import Arc
    from pyomo.environ import units as u

    base = 10.                                                                 # mol/s CO2 make-up in the solver; every flow and duty is proportional to it and is scaled afterwards
    np, comps = M.np, M.names
    P, Tr, Ts = d["P_bar"] * 1e5, d["T_C"] + 273.15, d["T_sep_C"] + 273.15
    Ps = P * (1 - FIXED["pressure_drop"])
    Tf, Tm = FIXED["T_feed_C"] + 273.15, FIXED["T_intercool_C"] + 273.15
    units = dict(time=u.s, length=u.m, mass=u.kg, amount=u.mol, temperature=u.K)
    m = pyo.ConcreteModel()
    fs = m.fs = FlowsheetBlock(dynamic=False)

    def package(names, phase):
        pure = {c: dict(type=Component, enth_mol_ig_comp=NIST, entr_mol_ig_comp=NIST, cp_mol_ig_comp=NIST,
                        parameter_data=dict(mw=(M.MW[M.i[c]] / 1e3, u.kg / u.mol), pressure_crit=(SPECIES[c][2] * 1e5, u.Pa), temperature_crit=(SPECIES[c][1], u.K), omega=SPECIES[c][3], cp_mol_ig_comp_coeff=dict(zip("ABCDEFGH", SPECIES[c][4])))) for c in names}
        return GenericParameterBlock(components=pure, phases={phase: dict(type=VaporPhase if phase == "Vap" else LiquidPhase, equation_of_state=Cubic, equation_of_state_options=dict(type=CubicType.PR))}, base_units=units,
                                     state_definition=FpcTP, state_bounds=dict(flow_mol_phase_comp=(0, 1, 1e6, u.mol / u.s), temperature=(230, 300, 1500, u.K), pressure=(1e4, 1e5, 3e7, u.Pa)), pressure_ref=(1e5, u.Pa), temperature_ref=(T0, u.K),
                                     parameter_data=dict(PR_kappa={(a, b): KIJ.get((a, b), KIJ.get((b, a), 0.)) for a in names for b in names}))

    start = ComponentMap()                                                     # state block -> (flows, T, P) from the numpy calculation

    def put(port_or_state, n, T, p):
        start[port_or_state] = (n, T, p)

    fs.gas = package(comps, "Vap")
    gp = dict(property_package=fs.gas)
    fs.rxn = GenericReactionParameterBlock(property_package=fs.gas, base_units=units, rate_reactions={k: dict(stoichiometry={("Vap", j): v for j, v in st.items() if v}, heat_of_reaction=constant_dh_rxn, parameter_data=dict(dh_rxn_ref=(0, u.J / u.mol))) for k, _, _, st in rx})

    # make-up trains: pure components, equal pressure ratios, cooled between stages; a feed above the loop pressure is let down
    ends, works, coolers = {}, [], []
    for name, c, p0 in (("co2", "CO2", FIXED["P_co2_bar"]), ("reactant", d["reactant"], FIXED["P_reactant_bar"])):
        pk = package([c], "Vap")
        fs.add_component(name + "_props", pk)
        S, n = Mix([c]), base * L["makeup"][M.i[c]:M.i[c] + 1]
        rise = d["P_bar"] / p0
        k = max(1, math.ceil(math.log(rise) / math.log(FIXED["stage_ratio"]))) if rise > 1 + 1e-6 else 0
        T, p, prev = Tf, p0, None
        for j in range(max(k, 1)):
            K = PressureChanger(property_package=pk, compressor=k > 0, thermodynamic_assumption=TA.isentropic if k else TA.adiabatic)
            fs.add_component(f"K_{name}_{j + 1}", K)
            if prev is not None:
                fs.add_component(f"a_{name}_{j + 1}", Arc(source=prev, destination=K.inlet))
            p2 = p * rise**(1 / max(k, 1))
            K.outlet.pressure.fix(p2 * 1e5)
            T2, Tis = shaft(S, n, T, p, p2, FIXED["efficiency"]) if k else (throttle(S, n, T, p, p2), T)
            put(K.control_volume.properties_in[0], n, T, p * 1e5)
            put(K.control_volume.properties_out[0], n, T2, p2 * 1e5)
            if k:
                K.efficiency_isentropic.fix(FIXED["efficiency"])
                put(K.properties_isentropic[0], n, Tis, p2 * 1e5)
                works.append(K.work_mechanical[0])
            if j == 0:
                first, K.inlet.temperature[0].value = K, Tf
                K.inlet.temperature.fix(Tf)
                K.inlet.pressure.fix(p0 * 1e5)
            prev, T, p = K.outlet, T2, p2
            if j < k - 1:
                E = Heater(property_package=pk)
                fs.add_component(f"E_{name}_{j + 1}", E)
                fs.add_component(f"b_{name}_{j + 1}", Arc(source=prev, destination=E.inlet))
                E.outlet.temperature.fix(Tm)
                put(E.control_volume.properties_in[0], n, T, p * 1e5)
                put(E.control_volume.properties_out[0], n, Tm, p * 1e5)
                coolers.append(E.heat_duty[0])
                prev, T = E.outlet, Tm
        ends[name] = (c, first.inlet, prev, T)

    fs.M101 = Mixer(inlet_list=["co2", "reactant", "recycle"], momentum_mixing_type=MomentumMixingType.none, **gp)
    fs.M101.mixed_state[0].pressure.fix(P)
    fs.H101 = Heater(**gp)
    fs.R101 = StoichiometricReactor(reaction_package=fs.rxn, has_heat_of_reaction=False, has_heat_transfer=True, has_pressure_change=False, **gp)       # formation enthalpies are inside the stream enthalpies
    fs.K201 = PressureChanger(compressor=True, thermodynamic_assumption=TA.isentropic, **gp)
    fs.s1 = Arc(source=fs.M101.outlet, destination=fs.H101.inlet)
    fs.s2 = Arc(source=fs.H101.outlet, destination=fs.R101.inlet)
    fs.s3 = Arc(source=fs.K201.outlet, destination=fs.M101.recycle)             # closes the recycle
    pyo.TransformationFactory("network.expand_arcs").apply_to(m)
    F = lambda port, c: port.flow_mol_phase_comp[0, "Vap", c]                   # noqa: E731

    fs.feeds = pyo.ConstraintList()
    for name, (c, _, end, T) in ends.items():                                   # pure stream into the mixture
        port = getattr(fs.M101, name)
        for j in comps:
            if j == c:
                fs.feeds.add(F(port, j) == end.flow_mol_phase_comp[0, "Vap", c])
            else:
                F(port, j).fix(0)
        fs.feeds.add(port.temperature[0] == end.temperature[0])
        fs.feeds.add(1e-5 * port.pressure[0] == 1e-5 * end.pressure[0])
        put(getattr(fs.M101, name + "_state")[0], base * M.n({c: L["makeup"][M.i[c]]}), T, P)
    F(ends["co2"][1], "CO2").fix(base)

    fs.H101.outlet.temperature.fix(Tr)
    fs.R101.outlet.temperature.fix(Tr)
    a, b = "CO2", d["reactant"]
    fs.ratio = pyo.Constraint(expr=F(fs.H101.inlet, b) == d["ratio_reactant_co2"] * F(fs.H101.inlet, a))      # design specification: reactant make-up holds the inlet ratio
    made = lambda k: fs.R101.rate_reaction_extent[0, k]                         # noqa: E731
    others, one = [(k, c, s) for k, c, s, _ in rx if k not in L["back1"]], sum(s for k, _, s, _ in rx if k not in L["back1"])
    fs.conv = pyo.Constraint([k for k, *_ in others], rule=lambda _, k: made(k) == next(s / c for q, c, s in others if q == k) / one * (L["X1"] * F(fs.R101.inlet, a) - sum(made(j) for j in L["back1"]) if HOLD_CONVERSION else L["X1"] * L["rest"] * F(fs.R101.inlet, a)))

    # condenser and separator: equal temperature, pressure and fugacity in every phase that exists
    out = fs.R101.control_volume.properties_out[0]
    fs.vapour = fs.gas.build_state_block([0], defined_state=False)
    vap, liquids = fs.vapour[0], {}
    for name in L["phases"]:
        if name != "vapour":
            names = [c for c in comps if (c not in HEAVY if name == "liquid" else c != "H2O")]
            fs.add_component(name + "_props", package(names, "Liq"))
            fs.add_component(name, getattr(fs, name + "_props").build_state_block([0], defined_state=False))
            liquids[name] = (getattr(fs, name)[0], names)
    lnf = lambda s, p, c: s.log_mole_frac_phase_comp[p, c] + pyo.log(s.fug_coeff_phase_comp[p, c])      # noqa: E731
    G = M.ideal(Tr)[0] - Tr * M.ideal(Tr)[1]
    lnq = lambda st: sum(v * (lnf(out, "Vap", j) + math.log(d["P_bar"]) + float(G[M.i[j]]) / (R * Tr)) for j, v in st.items() if v)      # noqa: E731
    fs.driving = pyo.ConstraintList()                                          # by-product CO and CH4: amount made follows 1 - Q/K, see the text at the top
    for k, _, _, st in rx:
        if k in L["back1"]:
            y1 = L["ln1"][k]
            fs.driving.add(lnq(st) == y1 if y1 >= 0 else -math.expm1(y1) * made(k) == d["selectivity"][k] / sum(d["selectivity"].values()) * L["X1"] * F(fs.R101.inlet, a) * (1 - pyo.exp(lnq(st))))
    fs.split = pyo.Constraint(comps, rule=lambda _, c: out.flow_mol_phase_comp["Vap", c] == vap.flow_mol_phase_comp["Vap", c] + sum(s.flow_mol_phase_comp["Liq", c] for s, names in liquids.values() if c in names))
    fs.fugacity = pyo.ConstraintList()
    for s, names in liquids.values():
        for c in names:
            fs.fugacity.add(lnf(vap, "Vap", c) == lnf(s, "Liq", c))
    for s in [vap] + [s for s, _ in liquids.values()]:
        s.temperature.fix(Ts)
        s.pressure.fix(Ps)
    # product recovery from the gas, purge, recycle compressor
    fs.back = pyo.Constraint(comps, rule=lambda _, c: F(fs.K201.inlet, c) == (1 - L["w"]) * (1 - L["take"][M.i[c]]) * vap.flow_mol_phase_comp["Vap", c])
    fs.K201.inlet.temperature.fix(Ts)
    fs.K201.inlet.pressure.fix(Ps)
    fs.K201.outlet.pressure.fix(P)
    fs.K201.efficiency_isentropic.fix(FIXED["efficiency"])

    # starting point
    rec = base * L["recycle"]
    T2, Tis = shaft(M, rec, Ts, Ps / 1e5, P / 1e5, FIXED["efficiency"])
    for s, n, T, p in ((fs.K201.control_volume.properties_in[0], rec, Ts, Ps), (fs.K201.control_volume.properties_out[0], rec, T2, P), (fs.K201.properties_isentropic[0], rec, Tis, P), (fs.M101.recycle_state[0], rec, T2, P), (vap, base * L["phases"]["vapour"], Ts, Ps),
                       (fs.H101.control_volume.properties_out[0], base * L["inlet"], Tr, P), (fs.R101.control_volume.properties_in[0], base * L["inlet"], Tr, P), (out, base * L["outlet"], Tr, P)):
        put(s, n, T, p)
    from scipy.optimize import brentq
    h = sum(M.H(q, T, d["P_bar"]) for q, T in [(rec, T2)] + [(base * M.n({c: L["makeup"][M.i[c]]}), T) for c, _, _, T in ends.values()])
    Tmix = brentq(lambda t: M.H(base * L["inlet"], t, d["P_bar"]) - h, 200, 1500)
    for s in (fs.M101.mixed_state[0], fs.H101.control_volume.properties_in[0]):
        put(s, base * L["inlet"], Tmix, P)
    for name, (s, names) in liquids.items():
        put(s, base * np.array([L["phases"][name][M.i[c]] for c in names]), Ts, Ps)
    for s, (n, T, p) in start.items():
        ph = list(s.params.phase_list)[0]
        for c, q in zip(s.component_list, n):
            v = s.flow_mol_phase_comp[ph, c]
            if not v.fixed:
                v.value = float(q)
            s.mole_frac_phase_comp[ph, c].value = float(max(q / n.sum(), 1e-20))
            if s.is_property_constructed("log_mole_frac_phase_comp"):
                s.log_mole_frac_phase_comp[ph, c].value = math.log(max(q / n.sum(), 1e-20))
        for v, q in ((s.temperature, T), (s.pressure, p)):
            if not v.fixed:
                v.value = float(q)
    for k, c, s, _ in rx:
        fs.R101.rate_reaction_extent[0, k].value = base * s / c * L["X"] * L["inlet"][M.i["CO2"]]
    solver = get_solver(options={"max_iter": 200, "max_cpu_time": 40, "tol": 1e-8, "constr_viol_tol": 1e-8})
    r = solver.solve(m)
    size = r.problem[0]
    assert size.number_of_variables == size.number_of_constraints, (size.number_of_variables, size.number_of_constraints)       # as many equations as unknowns, counted by the solver interface

    val = lambda x: float(pyo.value(x))                                        # noqa: E731
    flow = lambda s, ph="Vap": np.array([val(s.flow_mol_phase_comp[ph, c]) if c in s.component_list else 0. for c in comps]) / base      # noqa: E731
    ph = {"vapour": flow(vap), **{k: flow(s, "Liq") for k, (s, _) in liquids.items()}}
    q_sep = (sum(val(s.enth_mol_phase[p]) * sum(val(s.flow_mol_phase_comp[p, c]) for c in s.component_list) for s, p in [(vap, "Vap")] + [(s, "Liq") for s, _ in liquids.values()]) - val(out.enth_mol_phase["Vap"]) * flow(out).sum() * base) / base
    return dict(ok=pyo.check_optimal_termination(r), termination=str(r.solver.termination_condition) + (" (acceptable level only)" if "Acceptable" in str(r.solver[0].message) else ""), variables=int(size.number_of_variables), phases=ph, inlet=flow(fs.R101.control_volume.properties_in[0]), outlet=flow(out),
                recycle=flow(fs.K201.control_volume.properties_out[0]), recycle_in=flow(fs.M101.recycle_state[0]), co2=val(F(ends["co2"][1], "CO2")) / base, reactant=val(F(ends["reactant"][1], b)) / base,
                feed_work=sum(map(val, works)) / base, recycle_work=val(fs.K201.work_mechanical[0]) / base, heat=val(fs.H101.heat_duty[0]) / base, reactor=val(fs.R101.heat_duty[0]) / base, intercool=sum(map(val, coolers)) / base, condenser=q_sep,
                T_mix=val(fs.M101.mixed_state[0].temperature), T_recycle=val(fs.K201.outlet.temperature[0]), stages={k: sum(1 for x in fs.component_objects(pyo.Block, descend_into=False) if x.local_name.startswith(f"K_{k}_")) for k in ends})


def shaft(M, n, T, P, P2, eff):
    """outlet temperature of a compressor and of the ideal one"""
    from scipy.optimize import brentq
    x = n / n.sum()
    S = lambda t, p: x @ M.ideal(t)[1] - R * math.log(p) + M.pr(x, t, p)[2]     # noqa: E731
    H = lambda t, p: x @ M.ideal(t)[0] + M.pr(x, t, p)[1]                       # noqa: E731
    Ti = brentq(lambda t: S(t, P2) - S(T, P), T - 1, T + 600)
    h = H(T, P) + (H(Ti, P2) - H(T, P)) / eff
    return brentq(lambda t: H(t, P2) - h, T - 1, T + 900), Ti


def throttle(M, n, T, P, P2):
    from scipy.optimize import brentq
    return brentq(lambda t: M.H(n, t, P2) - M.H(n, T, P), T - 100, T + 100)


def solve(d):
    try:
        rx, main = reactions(d)
        M = Mix([c for c in SPECIES if c in {"CO2", "H2", "H2O", d["reactant"]} | {k for *_, st in rx for k, v in st.items() if v} and not (c == "H2O" and d["reactant"] == "CH4")])
        T, P = d["T_C"] + 273.15, d["P_bar"]
        ln1 = {k: y / c for (k, c, _, _), y in zip(rx, single_pass(d, M, rx).values())}
        k = max(ln1, key=ln1.get)
        if ln1[k] > TOL:                                                       # the measured numbers themselves
            fix = possible(d, M, rx, main, k)
            hint = "".join(f". Possible with {k} selectivity of at most {v:.2g}" for n, v in fix.items() if n.startswith("sel") and v)
            return dict(status="refused", reason=f"{k} is beyond chemical equilibrium already in a single pass of CO2 and {d['reactant']} at {d['T_C']:g} C, {P:g} bar with conversion {d['conversion_co2']:g} (ln Q/K = {ln1[k]:.2f} per carbon, up to {TOL} is accepted)" + hint, single_pass_ln_Q_over_K=ln1, possible=fix)
        L = loop(d, M, rx, main)
        given, rx = rx, L["rx"]                                                # from here on the shares that hold in the loop
        if len(M.flash(L["outlet"], T, P)) > 1:
            raise Stop("the products would partly condense inside the reactor at this temperature and pressure; the reactor model is gas phase only")
    except Stop as e:
        return dict(status="refused", reason=str(e))
    eq = compare(d, M, rx, L)
    k, warn = eq["limiting_product"], []
    x = eq["ln_Q_over_K_per_carbon"][k]
    text = f"{k} is beyond chemical equilibrium: at {d['T_C']:g} C, {P:g} bar and this reactor inlet the requested products allow a conversion of {eq['conversion_same_products']:.3f}, {L['X']:.3g} was requested (ln Q/K = {x:.2f} per carbon)"
    if x > TOL:
        fix = possible(d, M, given, main, k)
        hint = [f"purge_fraction of at least {fix['purge_fraction_min']:.3g}"] if fix["purge_fraction_min"] else []
        hint += [f"{k} selectivity of at most {v:.2g}" for n, v in fix.items() if n.startswith("sel") and v]
        return dict(status="refused", reason=text + (". Possible with " + " or with ".join(hint) if hint else ". No purge makes it possible: lower conversion_co2 or change T_C, P_bar or the ratio"), equilibrium=eq, possible=fix, single_pass_ln_Q_over_K=ln1)
    if x > 0:
        warn.append(text + "; within the uncertainty of the formation enthalpies, so solved")
    s = flowsheet(d, M, rx, L)
    if not s["ok"]:                                                            # numbers of an unfinished solve are not given out
        return dict(status="failed", termination=s["termination"], reason="the flowsheet solver stopped without a solution", equilibrium=eq)

    import idaes
    import pyomo.version
    np = M.np
    scale = d["feed_co2_kg_h"] / (M.MW[M.i["CO2"]] * 3.6) / s["co2"]            # mol/s of CO2 per mol/s in the solver
    vap = s["phases"]["vapour"]
    liq = sum(v for k, v in s["phases"].items() if k != "vapour") + 0 * vap
    keep = M.n({c: L["r"] for c in L["prod"]})
    flows = {"co2_feed": (M.n({"CO2": s["co2"]}), FIXED["T_feed_C"], FIXED["P_co2_bar"]), "reactant_feed": (M.n({d["reactant"]: s["reactant"]}), FIXED["T_feed_C"], FIXED["P_reactant_bar"]), "reactor_in": (s["inlet"], d["T_C"], P), "reactor_out": (s["outlet"], d["T_C"], P)}
    Ps = P * (1 - FIXED["pressure_drop"])
    after = (1 - L["take"]) * vap
    flows |= {k: (v, d["T_sep_C"], Ps) for k, v in s["phases"].items()} | {"recycle": (s["recycle"], s["T_recycle"] - 273.15, P), "purge": (L["w"] * after, d["T_sep_C"], Ps), "product": (L["take"] * vap + keep * liq, d["T_sep_C"], Ps), "residue": ((1 - keep) * liq, d["T_sep_C"], Ps)}
    S = {k: dict({c: float(q * M.MW[j] * 3.6 * scale) for j, (c, q) in enumerate(zip(M.names, n))}, total=float(n @ M.MW * 3.6 * scale), T_C=float(t), P_bar=float(p)) for k, (n, t, p) in flows.items()}
    ein = (flows["co2_feed"][0] + flows["reactant_feed"][0]) @ M.atoms
    eout = sum(flows[k][0] for k in ("purge", "product", "residue")) @ M.atoms
    into, gone = S["co2_feed"]["total"] + S["reactant_feed"]["total"], sum(S[k]["total"] for k in ("purge", "product", "residue"))
    kW = float(scale) / 1e3
    a, C = M.i["CO2"], M.atoms[:, 0]
    inert = [c for c in M.names if c not in ("CO2", d["reactant"], "H2O") and c not in L["prod"]]
    share = {c: float(s["inlet"][M.i[c]] / s["inlet"].sum()) for c in inert}
    if sum(share.values()) > .3:
        warn.append(f"by-products fill {100 * sum(share.values()):.0f} % of the reactor feed ({max(share, key=share.get)} most); recycle and purge loss are high")
    share1, share2 = {k: v for k, _, v, _ in given}, {k: float(v) for k, _, v, _ in rx}
    if L["X"] < .95 * L["X1"] or HOLD_CONVERSION and L["back1"]:
        warn.append("by-product " + " and ".join(f"{k} ({share1[k]:.3g} of the converted CO2 in a single pass, {share2[k]:.2g} in the loop)" for k in L["back1"]) + f" returns to the reactor and slows its own formation. conversion_co2 {d['conversion_co2']:g} is the single-pass value, {L['X']:.3f} holds in the loop")
    if d["reactant"] == "CH4":
        warn.append("CH4 and CO2 react 1:1 here. In a real reformer reverse water gas shift adds water and lowers H2/CO, and solid carbon can form; neither is in the model")
    if "C5plus" in M.i:
        warn.append("C5plus is calculated as n-octane")
    if "aromatics" in M.i:
        warn.append("aromatics is calculated as p-xylene")
    if len(s["phases"]) == 1:
        warn.append("nothing condenses at T_sep_C, all separation is by the stated product recovery")
    first = np.r_[L["inlet"], L["outlet"], L["recycle"], L["phases"]["vapour"]]
    second = np.r_[s["inlet"], s["outlet"], s["recycle"], vap]
    return dict(status="ok", termination=s["termination"], route=main, components=M.names, streams=S, mass_in=into, mass_out=gone, mass_error=abs(into - gone) / into,
                atom_error={e: float(abs(p - q) / p) if p else 0. for e, p, q in zip("CHO", ein, eout)}, loop_error=float(abs(s["recycle"] - s["recycle_in"]).max() * scale * 3.6 / into),
                heat_kW=s["heat"] * kW, reactor_heat_kW=s["reactor"] * kW, cooling_kW=-(s["intercool"] + s["condenser"]) * kW, power_kW=(s["feed_work"] + s["recycle_work"]) * kW, feed_power_kW=s["feed_work"] * kW, recycle_power_kW=s["recycle_work"] * kW, stages=s["stages"],
                reaction_heat_298_kJ_mol_co2=heat_298(rx), recycle_ratio_mol=float(s["recycle"].sum() / (s["co2"] + s["reactant"])), selectivity_in_loop=share2, conversion_in_loop=float(L["X"]), single_pass_ln_Q_over_K=ln1, conversion_overall=float(1 - (flows["purge"][0] + flows["residue"][0])[a] / s["co2"]), product_carbon_yield=float(flows["product"][0] @ C / ein[0]), T_mix_C=s["T_mix"] - 273.15,
                equilibrium=eq, warnings=warn, assumptions=dict(FIXED, note="fixed in the program, not chosen by the user"), sources=SOURCE, start_difference=float(abs(first - second).max() / first.max()), variables=s["variables"], versions=dict(idaes=idaes.__version__, pyomo=pyomo.version.version))


def run(d):
    """one input to one answer; wrong input is refused with its reason"""
    try:
        lost = missing(clean(d))
        if lost:
            return dict(status="missing", missing=lost)
        check(d)
        return solve(d)
    except ValueError as e:
        return dict(status="refused", reason=str(e))


if __name__ == "__main__":
    given = INPUT or json.load(sys.stdin)
    for d in given if isinstance(given, list) else [given]:
        print("RESULT " + json.dumps(run(d), indent=1 if INPUT else None), flush=True)
