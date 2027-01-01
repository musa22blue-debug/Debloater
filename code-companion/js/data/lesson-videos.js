// Focused YouTube videos for each lesson, picked from the lesson's own search query.
// Every entry was checked with YouTube oEmbed, its thumbnail and its embed URL.
// Full courses stay in CURATED_VIDEOS / GODOT_VIDEOS and are shown under "Full courses".
const video = (id, title, channel, duration) => ({
  id,
  title,
  channel,
  duration,
  thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  embed: `https://www.youtube-nocookie.com/embed/${id}`,
  url: `https://www.youtube.com/watch?v=${id}`,
});

import { GODOT_NEW_VIDEOS } from "./lesson-videos-godot.js";

export const LESSON_VIDEOS = {
  L01: [
    video("lj1AxGnIs5g", "Intro to Programming: A Beginner's Guide", "WhiteboardDoodles", "7:09"),
    video("x7X9w_GIm1s", "Python in 100 Seconds", "Fireship", "2:23"),
  ],
  L02: [
    video("Qi28uPKaH_A", "How to Run Python Programs ( .py files ) on Windows 11 ( All Options )", "Example Program", "6:13"),
    video("m_TsMTRL_aI", "How to Run Python in Visual Studio Code on Windows 10/11 [2025] | Run Sample Python Program", "CS CORNER Sunita Rai", "5:29"),
  ],
  L03: [
    video("juU0sPBdLtE", "How to print like a Pro in Python", "Indently", "6:09"),
    video("VSeADGG7d6U", "print Function | Python Tutorial", "Portfolio Courses", "12:32"),
  ],
  L04: [
    video("aml_h7hPUJs", "Indentation in Python (Part 1)", "Neso Academy", "11:42"),
    video("lCfOD6FXPt8", "03 Python Syntax, Indentation, and Comments #lec3", "Analytics With Rajat", "13:29"),
  ],
  L05: [
    video("LKFrQXaoSMQ", "Python variables for beginners ❎", "Bro Code", "13:31"),
    video("cQT33yu9pY8", "Python Variables - Python Tutorial for Beginners with Examples | Mosh", "Programming with Mosh", "6:36"),
  ],
  L06: [
    video("khKv-8q7YmY", "Python Tutorial for Beginners 3: Integers and Floats - Working with Numeric Data", "Corey Schafer", "11:55"),
    video("zv5Nvx29_5Q", "Python Numbers: Integers and Floats (Video Tutorial)", "AiCore", "4:39"),
  ],
  L07: [
    video("nghuHvKLhJA", "Python Quick Tip: F-Strings - How to Use Them and Advanced String Formatting", "Corey Schafer", "13:42"),
    video("4rBPrJfF-GM", "Escape Characters | Python Tutorial", "Portfolio Courses", "10:08"),
  ],
  L08: [
    video("ajrtAuDg3yw", "Python Tutorial: Slicing Lists and Strings", "Corey Schafer", "10:44"),
    video("tb6EYiHtcXU", "String methods in Python are easy! 〰️", "Bro Code", "12:05"),
  ],
  L09: [
    video("ycRaog_4L5w", "Beginner Python Tutorial 42 - Boolean and Comparison Operators", "Caleb Curry", "4:31"),
    video("9OK32jb_TdI", "Python Booleans || Python Tutorial || Learn Python Programming", "Socratica", "4:39"),
  ],
  L10: [
    video("i2i8YkFyLVs", "Precedence and Associativity of Arithmetic Operators", "Neso Academy", "9:05"),
    video("U08Jb-aeG6I", "Day 2: Stop Using Floats for Money! (Python's Decimal Library) | 30 Days of Python", "Pythonic Accountant", "5:59"),
    video("dYmQ22BvMlo", "Floating-Point Rounding Errors Explained: Why Decimal Datatype Over Double?", "Code it with Faisal", "4:16"),
  ],
  L11: [
    video("DB9Cq6TSTuQ", "Python user input ⌨️", "Bro Code", "7:18"),
    video("4OX49nLNPEE", "#18 Python Tutorial for Beginners | User input in Python | Command Line Input", "Telusko", "11:59"),
  ],
  L12: [
    video("FvMPfrgGeKs", "If statements in Python are easy (if, elif, else) 🤔", "Bro Code", "8:21"),
    video("Zp5MuPOtsSY", "Control Flow in Python - If Elif Else Statements", "Programming with Mosh", "16:08"),
  ],
  L13: [
    video("K47w0cpRLt4", "Python logical operators 🔣", "Bro Code", "6:26"),
    video("lPVke-p4S7s", "Comparison, Logical, and Membership Operators in Python | Python for Beginners", "Alex The Analyst", "7:14"),
  ],
  L14: [
    video("rRTjPnVooxE", "While loops in Python are easy! ♾️", "Bro Code", "6:58"),
    video("6iF8Xb7Z3wQ", "Python Tutorial for Beginners 7: Loops and Iterations - For/While Loops", "Corey Schafer", "10:14"),
  ],
  L15: [
    video("94UHCEmprCY", "Python For Loops - Python Tutorial for Absolute Beginners", "Programming with Mosh", "14:42"),
    video("dHANJ4l6fwA", "Python For Loops - Programming for Beginners", "Python Simplified", "5:19"),
  ],
  L16: [
    video("BTaPo33TBIM", "How to Use \"break\" and \"continue\" in Python \"while\" Loops", "Real Python", "4:08"),
    video("yCZBnjF4_tU", "#22 Python Tutorial for Beginners | Break Continue Pass in Python", "Telusko", "10:20"),
  ],
  L17: [
    video("APWy6Pc83gE", "Nested loops in Python are easy ➿", "Bro Code", "5:35"),
    video("k8SXsT5TLxQ", "#23 Python Tutorial for Beginners | Printing Patterns in Python", "Telusko", "7:56"),
  ],
  L18: [
    video("KAXvMbD1Zac", "Python Lists: Indexing & Slicing", "Real Python", "6:56"),
    video("ohCDWZgNIU0", "Python Lists  ||  Python Tutorial  ||  Learn Python Programming", "Socratica", "5:43"),
  ],
  L19: [
    video("0yySumZTxJ0", "ALL 11 LIST METHODS IN PYTHON EXPLAINED", "Indently", "9:23"),
    video("D3JvDWO-BY4", "Python Tutorial: Sorting Lists, Tuples, and Objects", "Corey Schafer", "12:08"),
    video("pyZmtVB7ofY", "Your Lists Are Being Copied WRONG In Python (Shallow Copy VS. Deep Copy)", "Indently", "6:44"),
  ],
  L20: [
    video("-MZiQaNI0QA", "Python Enumerate Function - Python Quick Tips", "Tech With Tim", "2:51"),
    video("qj-V2Ep4coY", "Zip Function in Python", "Telusko", "3:51"),
  ],
  L21: [
    video("yT-wF9_88Nw", "Unpacking a Tuple in Python", "Neso Academy", "9:28"),
    video("w6hL_dszMxk", "Python tuples 📋", "Bro Code", "3:09"),
  ],
  L22: [
    video("MZZSMaEAC2g", "Python dictionaries are easy 📙", "Bro Code", "8:06"),
    video("4t10v2QmTHU", "Python Dictionaries - Visually Explained", "Visually Explained", "10:12"),
  ],
  L23: [
    video("t9j8lCUGZXo", "What are Sets in Python? Python Tutorial for Absolute Beginners | Mosh", "Programming with Mosh", "4:31"),
    video("qv41OR37Syo", "Python sets 🍴", "Bro Code", "6:59"),
  ],
  L24: [
    video("fcLDzKH_5XM", "Python list comprehension 📰", "Bro Code", "6:08"),
    video("3dt4OGnU5sM", "Python Tutorial: Comprehensions - How they work and why you should be using them", "Corey Schafer", "18:29"),
  ],
  L25: [
    video("9Os0o3wzS_I", "Python Tutorial for Beginners 8: Functions", "Corey Schafer", "21:48"),
    video("JYGghB4ucUo", "Python Functions Made Easy (def, parameters, return)”", "CWP Academy (English)", "8:38"),
  ],
  L26: [
    video("7QCHpAtlSMo", "Python keyword arguments are awesome! 🗝️", "Bro Code", "6:44"),
    video("ijXMGpoMkhQ", "#33 Python Tutorial for Beginners | Function Arguments in Python", "Telusko", "7:52"),
  ],
  L27: [
    video("LWdsF79H1Pg", "print() vs. return in Python Functions", "Coding with Estefania", "4:48"),
    video("ZnBQfF5JFDM", "Python return statement 🔙", "Bro Code", "3:31"),
  ],
  L28: [
    video("QVdf0LgmICw", "Python Tutorial: Variable Scope - Understanding the LEGB rule and global/nonlocal statements", "Corey Schafer", "20:59"),
    video("QYUbLevwgDQ", "#36 Python Tutorial for Beginners | Global Keyword in Python | Global vs Local Variable", "Telusko", "8:21"),
  ],
  L29: [
    video("Vh__2V2tXUM", "Python *ARGS & **KWARGS are awesome! 📦", "Bro Code", "14:54"),
    video("kB829ciAXo4", "#35 Python Tutorial for Beginners | Keyworded Variable Length Arguments in Python | **kwargs", "Telusko", "4:52"),
  ],
  L30: [
    video("0YUdYk5E-w4", "#6: Python Docstrings | Python Best Practices", "Programiz", "5:49"),
    video("0oBLMwHdZ2Y", "The REAL Reason You Should Use Type Hints in Python", "ArjanCodes", "13:01"),
  ],
  L31: [
    video("qgUS3QyPgdM", "Read Python Error Tracebacks Like a Pro: The 5 Most Common Errors", "Data Science for Everyone", "15:32"),
    video("2XWndFy9BSA", "Top 10 Most Common ERRORS In Python (And How To FIX Them)", "Indently", "15:42"),
  ],
  L32: [
    video("NIWwJbo-9_8", "Python Tutorial: Using Try/Except Blocks for Error Handling", "Corey Schafer", "10:34"),
    video("j_q6NGOwDJo", "Python exception handling ⚠️", "Bro Code", "7:38"),
  ],
  L33: [
    video("1IYrmTTKOoI", "Write files using Python! ✍", "Bro Code", "13:47"),
    video("0EgSo7hsRWM", "Python Programming Tutorial #13 - How to Read a Text File", "Tech With Tim", "8:18"),
  ],
  L34: [
    video("Xi52tx6phRU", "CSV Files in Python  ||  Python Tutorial  ||  Learn Python Programming", "Socratica", "9:33"),
    video("pTT7HMqDnJw", "JSON in Python  ||  Python Tutorial  ||  Learn Python Programming", "Socratica", "6:16"),
  ],
  L35: [
    video("CqvZ3vGoGs0", "Python Tutorial for Beginners 9: Import Modules and Exploring The Standard Library", "Corey Schafer", "21:57"),
    video("XcfxkHrHTVE", "What are Python modules? 📨", "Bro Code", "6:36"),
  ],
  L36: [
    video("f0TrMH9s-VE", "Python Classes and Objects - OOP for Beginners", "Python Simplified", "8:01"),
    video("RpBBzci_cBk", "Python Classes, Objects, Inheritance & Polymorphism for Beginners", "Dave Gray", "19:32"),
  ],
  L37: [
    video("JH4q65dZPvY", "What exactly is 'self' in Python? [Easy explanation]", "Indently", "6:27"),
    video("WIP3-woodlU", "#50 Python Tutorial for Beginners | __init__ method", "Telusko", "6:45"),
  ],
  L38: [
    video("PIKiHq1O9HQ", "Class Methods, Static Methods, & Instance Methods EXPLAINED in Python", "Indently", "10:03"),
    video("jCzT9XFZ5bw", "Python OOP Tutorial 6: Property Decorators - Getters, Setters, and Deleters", "Corey Schafer", "9:32"),
    video("3ohzBxoFHAY", "Python OOP Tutorial 5: Special (Magic/Dunder) Methods", "Corey Schafer", "13:50"),
  ],
  L39: [
    video("AyD2VfCDX2o", "init and super Method with Inheritance in Python | 48", "Telusko", "5:13"),
    video("L4v9gKC7QxY", "Starting Object Oriented Composition and Inheritance: Python Basics", "Real Python", "18:27"),
  ],
  L40: [
    video("vBH6GRJ1REM", "Python dataclasses will save you HOURS, also featuring attrs", "mCoding", "8:49"),
    video("a2T-a0JwNwA", "Python Dataclasses: From Basic to Advanced Features", "Alex Mux", "10:06"),
  ],
  L41: [
    video("Kg1Yvry_Ydk", "Python Tutorial: VENV (Mac & Linux) - How to Use Virtual Environments with the Built-In venv Module", "Corey Schafer", "14:18"),
    video("APOPm01BVrk", "Python Tutorial: VENV (Windows) - How to Use Virtual Environments with the Built-In venv Module", "Corey Schafer", "17:10"),
  ],
  L42: [
    video("1Lfv5tUGsn8", "Unit Tests in Python || Python Tutorial || Learn Python Programming", "Socratica", "8:49"),
    video("v1MtwCPTmBI", "python: what is assert? (beginner) anthony explains #240", "anthonywritescode", "8:39"),
  ],
  L43: [
    video("bHx8A8tbj2c", "Start Python Debugging With pdb", "Real Python", "4:15"),
    video("qw1QnZ9l4hI", "🔥Day 101 - Python Debugging Techniques | Tracebacks, Breakpoints & Logging Explained", "NetGuardians", "9:31"),
  ],
  L44: [
    video("-51jxlQaxyA", "How To Use JSON In Python", "Tech With Tim", "6:11"),
    video("9N6a-VLBa2I", "Python Tutorial: Working with JSON Data using the json Module", "Corey Schafer", "20:34"),
  ],
  G01: [
    video("wOTZo0a_Fek", "How to Install Godot (Game Engine) on PC or Laptop - Full Guide", "Guideon", "3:16"),
    video("5V9f3MT86M8", "Start Your Game Creation Journey Today! (Godot beginner tutorial)", "Coco Code", "22:02"),
  ],
  G02: [
    video("y0QAvyv9Wbw", "All There Is To Know About Godot's Scenes and Nodes", "GDQuest", "8:14"),
    video("K0sIZSRtBsI", "How to Compose Scenes with Nodes and SceneTrees in Godot - Godot Fundamentals", "Game Dev Artisan", "10:10"),
  ],
  G03: [
    video("pyhBx2JdNmg", "Your First Code! Hello World in GDScript (Godot 4.5) | GDScript Basics", "Godot Dev Checkpoint", "10:05"),
    video("4FGC0J3SlEs", "Code Your First Script with Godot and GDScript", "GDQuest", "24:48"),
  ],
  G04: [
    // Primary replaced in 2.9.0: the verified Godot 4-era Brackeys variables
    // chapter (same pick as G20's alternate). The two older picks stay listed
    // as alternates in the lesson player and are not re-verified in this build.
    {
      id: "e1zJS31tr88",
      title: "How to program in Godot - GDScript Tutorial",
      channel: "Brackeys",
      duration: "58:09",
      lengthSeconds: 3489,
      thumb: "https://i.ytimg.com/vi/e1zJS31tr88/hqdefault.jpg",
      embed: "https://www.youtube-nocookie.com/embed/e1zJS31tr88",
      url: "https://www.youtube.com/watch?v=e1zJS31tr88",
      start: 518,
      end: null,
      version: "Godot 4",
      versionBasis: "upload year; metadata does not name a version",
      publishDate: "2024-05-12",
      language: "English",
      matchWhy: "Brackeys Variables 1.0 chapter (timestamp from the video description) introduces variables and changing values. Chapter timestamp verified in the description: 8:38 - Variables 1.0.",
      captionsVerified: false,
      chaptersVerified: true,
      verifiedAt: "2027-01-01",
      verified: true,
    },
    video("I2ayPe3Y4D4", "Variable Basics (Updated) | Godot GDScript Tutorial | Ep 1.1", "Godot Tutorials", "8:11"),
    video("_oquCodoVl8", "Export Keyword | Godot GDScript Tutorial | Ep 21", "Godot Tutorials", "7:46"),
  ],
  G05: [
    video("KceMokK2qFA", "How to Create SMOOTH Player Movement in Godot 4.0", "DevWorm", "15:38"),
    video("uRoh_H8F2Qs", "Basic 2D Movement! Making a Character Walk (Godot 4.5) | CharacterBody2D & Physics", "Godot Dev Checkpoint", "10:00"),
  ],
  G06: [
    video("qG0XRveAMfc", "Make a Ninja Platformer (in Godot 4) - P4 Gravity and Jumping", "Heartbeast", "17:08"),
    video("jQKxOEbbirA", "Fall, Jump, Gravity in Godot. How to move_and_slide tutorial", "Rafa Fiedo", "11:14"),
  ],
  G07: [
    video("4nlyb2DZzUo", "Godot 4 Tutorial - Heart Platformer P5 - Hazards and Collision Layers/Masks", "Heartbeast", "25:00"),
    video("GiZuWjXmvcc", "Full Guide To 2D Collisions in Godot 4", "DevWorm", "12:04"),
  ],
  G08: [
    video("Qlq8pBB2htg", "How to Use Signals in Godot 4 - Editor vs. Code", "GDQuest", "8:55"),
    video("6wGI4c5p4JI", "First Class Functions and Signals in GDScript - Godot 4", "GDQuest", "6:53"),
  ],
  G09: [
    video("UxwKeoENwwE", "Faster & Better Access to your GODOT Nodes!", "GDQuest", "4:12"),
    video("fb68YXIBinc", "What's the best way to \"get\" nodes in Godot?", "Queble", "5:59"),
  ],
  G10: [
    video("84_Rv79d4yw", "Top Down Survival Shooter In Godot | Part 3 - Enemy Spawner", "Coding With Russ", "10:59"),
    video("Rg2E_LE9Oe8", "How to Spawn Objects in Godot 4 (Instantiate Explained)", "Generalist Programmer", "8:29"),
  ],
  G11: [
    video("fbAFK1ExAkM", "How to add game over screen and restart function in Godot mobile game", "Code with NK", "2:58"),
    video("x-CNFPD-P1o", "Making a Game Over Screen in only 10 Minutes - Godot Mini Tutorial", "Aarimous", "10:00"),
  ],
  G12: [
    video("jQvcTiVwUgw", "Declutter Your Godot 4 Project: Singletons/Autoloads All Over The Place...", "GDQuest", "3:14"),
    video("tfqJjDw0o7Y", "Save and Load Settings in Godot 4 with ConfigFile | Let's Godot", "DashNothing", "14:41"),
  ],
  G13: [
    video("-MQHFcHegOk", "Godot Game Juice Tutorial 2: Tweening and Particles", "GDQuest", "6:14"),
    video("216_5nu4aVQ", "Secrets of Game Feel and Juice", "Game Maker's Toolkit", "5:19"),
  ],
  G14: [
    video("_QgibOnAtek", "Godot 4 Audio Stream Player Tutorial", "Gwizz", "3:53"),
    video("X1XCTpo8mec", "Export Your Game to Windows with Godot 4 - Tutorial", "Muddy Wolf", "4:18"),
  ],
  G15: [
    video("jdVC7NxYx2c", "Make a 2D Platformer in Godot 4 - Complete Beginner Tutorial (GDScript, Godot 4.7)", "Back To Code", "13:39"),
    video("32Ew2EAnbkk", "How To Make Collectible Coins In Godot!  || Weekly Godot Challenge #25", "Coding Quests", "6:09"),
  ],
};

export function videosForLesson(lessonId) {
  return LESSON_VIDEOS[lessonId] || GODOT_NEW_VIDEOS[lessonId] || [];
}

