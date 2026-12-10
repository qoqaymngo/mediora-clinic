BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO clinic_content VALUES
('clinic','{"name":"Медиора","descriptor":"Семейная клиника","headline":"Врачи, которым можно доверять","intro":"Выберите специалиста и удобное время. Онлайн-запись займёт пару минут.","phone":"+7 (700) 000-24-24","email":"hello@mediora.example","address":"Кызылорда, проспект Абая, 25","hours":"Пн–Сб, 09:00–18:00","about":"«Медиора» объединяет врачей разных специальностей для наблюдения взрослых и детей. На приёме можно обсудить симптомы, задать вопросы и получить понятный план дальнейших действий.","latitude":44.848,"longitude":65.500,"currency":"KZT"}'),
('advantages','[{"icon":"calendar","title":"Удобное время","text":"Актуальное расписание и перенос приёма из личного кабинета."},{"icon":"person","title":"Врачи для всей семьи","text":"Специалисты для взрослых и детей в одной клинике."},{"icon":"list","title":"Понятные цены","text":"Стоимость и длительность приёма указаны до записи."}]'),
('steps','[{"title":"Выберите врача","text":"Найдите специалиста по направлению или имени."},{"title":"Выберите время","text":"Откройте календарь и выберите свободное окно."},{"title":"Подтвердите запись","text":"Детали визита появятся в личном кабинете."}]'),
('faq','[{"question":"Что взять с собой на первый приём?","answer":"Возьмите удостоверение личности и результаты предыдущих обследований, если они есть."},{"question":"Как перенести или отменить приём?","answer":"Откройте раздел «Мои записи» в личном кабинете и выберите нужное действие."},{"question":"Как узнать стоимость приёма?","answer":"Стоимость указана на странице услуг и при выборе услуги."},{"question":"Можно ли записаться по телефону?","answer":"Да, позвоните в регистратуру по номеру на странице контактов."}]');

INSERT INTO specialties (name, description, icon) VALUES
('Терапия','Первичный приём и профилактика','stethoscope'),
('Кардиология','Здоровье сердца и сосудов','heart'),
('Педиатрия','Здоровье детей и подростков','child'),
('Неврология','Заболевания нервной системы','brain'),
('Дерматология','Здоровье кожи, волос и ногтей','spark');

CREATE TEMP TABLE demo_doctors (alias text, name text, specialty text, experience int, education text, bio text, photo text) ON COMMIT DROP;
INSERT INTO demo_doctors VALUES
('doctor','Айгуль Сейдахметова','Терапия',16,'КазНМУ имени С. Д. Асфендиярова','Ведёт первичный приём взрослых и помогает составить план наблюдения.','/assets/clinic-hero.webp'),
('cardio','Данияр Нургалиев','Кардиология',13,'Медицинский университет Астана','Ведёт пациентов с повышенным давлением и нарушениями сердечного ритма.','/assets/doctor-cardio.webp'),
('pediatr','Анна Воронцова','Педиатрия',11,'Карагандинский медицинский университет','Принимает детей и подростков, проводит профилактические осмотры.','/assets/doctor-pediatr.webp'),
('neuro','Марат Иманбаев','Неврология',15,'КазНМУ имени С. Д. Асфендиярова','Консультирует по вопросам головной боли и болей в спине.','/assets/doctor-neuro.webp'),
('derm','Алина Петрова','Дерматология',9,'Медицинский университет Астана','Консультирует взрослых и подростков по вопросам здоровья кожи.','/assets/doctor-derm.webp'),
('therapy','Елена Ким','Терапия',12,'Карагандинский медицинский университет','Проводит первичные и повторные консультации для взрослых.','/assets/doctor-therapy.webp'),
('heart','Асем Мусина','Кардиология',17,'КазНМУ имени С. Д. Асфендиярова','Ведёт профилактические приёмы и наблюдает пациентов.','/assets/doctor-heart.webp'),
('kids','Руслан Абдрахманов','Педиатрия',8,'Медицинский университет Астана','Консультирует семьи по вопросам роста и развития детей.','/assets/doctor-kids.webp');
INSERT INTO users (full_name,email,phone,password_hash,role)
SELECT name,alias || '@mediora.example','+7700000' || (2430+row_number() OVER ()),crypt('MedioraDemo2026!',gen_salt('bf',12)),'doctor' FROM demo_doctors;
INSERT INTO users (full_name,email,phone,password_hash,role)
SELECT name,alias || '@mediora.example',phone,crypt('MedioraDemo2026!',gen_salt('bf',12)),role FROM (VALUES
('Администратор клиники','admin','+77000002441','admin'),('Мария Соколова','patient','+77000002442','patient'),
('Сергей Ли','sergey','+77000002443','patient'),('Динара Ахметова','dinara','+77000002444','patient')
) AS v(name,alias,phone,role);
INSERT INTO doctors (user_id,specialty_id,experience_years,education,bio,photo_url)
SELECT u.id,s.id,d.experience,d.education,d.bio,d.photo FROM demo_doctors d
JOIN users u ON u.email=d.alias || '@mediora.example' JOIN specialties s ON s.name=d.specialty ORDER BY u.id;
INSERT INTO services (specialty_id,name,price,duration_minutes)
SELECT s.id,v.name,v.price,v.duration FROM (VALUES
('Терапия','Первичный приём терапевта',8000,30),('Терапия','Повторный приём терапевта',6000,20),
('Кардиология','Первичный приём кардиолога',12000,40),('Кардиология','ЭКГ с расшифровкой',5500,20),
('Педиатрия','Первичный приём педиатра',9000,30),('Педиатрия','Профилактический осмотр ребёнка',7500,30),
('Неврология','Первичный приём невролога',11000,40),('Неврология','Повторный приём невролога',8500,20),
('Дерматология','Первичный приём дерматолога',10000,30),('Дерматология','Дерматоскопия',6500,20)
) AS v(specialty,name,price,duration) JOIN specialties s ON s.name=v.specialty;
INSERT INTO doctor_schedules (doctor_id,day_of_week,start_time,end_time,slot_duration_minutes)
SELECT d.id,day,shift.start_time,shift.end_time,20 FROM doctors d CROSS JOIN generate_series(1,6) AS day
CROSS JOIN (VALUES (TIME '09:00',TIME '12:40'),(TIME '14:00',TIME '18:00')) AS shift(start_time,end_time);
INSERT INTO doctor_days_off (doctor_id,date,reason)
SELECT min(id),(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Qyzylorda')::date+8,'Учебный день' FROM doctors;
WITH next_day AS (
 SELECT min(d::date) AS date FROM generate_series((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Qyzylorda')::date+1,
 (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Qyzylorda')::date+7,INTERVAL '1 day') AS d WHERE extract(isodow FROM d)<7
)
INSERT INTO appointments (patient_id,doctor_id,service_id,appointment_date,appointment_time,status,reason)
SELECT p.id,d.id,s.id,n.date+v.offset_days,v.time,v.status,'Плановая консультация' FROM (VALUES
('patient','doctor','Первичный приём терапевта',-14,TIME '10:00','completed'),
('sergey','cardio','Первичный приём кардиолога',-10,TIME '11:00','completed'),
('dinara','pediatr','Первичный приём педиатра',-8,TIME '14:00','completed'),
('patient','doctor','Первичный приём терапевта',0,TIME '10:00','confirmed'),
('sergey','cardio','ЭКГ с расшифровкой',0,TIME '11:00','pending'),
('dinara','pediatr','Первичный приём педиатра',0,TIME '14:00','cancelled')
) AS v(patient,doctor,service,offset_days,time,status) JOIN users p ON p.email=v.patient || '@mediora.example'
JOIN users u ON u.email=v.doctor || '@mediora.example' JOIN doctors d ON d.user_id=u.id
JOIN services s ON s.name=v.service CROSS JOIN next_day n;
INSERT INTO reviews (appointment_id,patient_id,doctor_id,rating,comment)
SELECT a.id,a.patient_id,a.doctor_id,v.rating,v.comment FROM appointments a
JOIN users p ON p.id=a.patient_id JOIN (VALUES
('patient',5,'Врач внимательно выслушала и объяснила, что проверить дальше. Записалась на удобное время.'),
('sergey',5,'Приём начался вовремя. Получил ответы на вопросы и понятный план наблюдения.'),
('dinara',4,'Ребёнок быстро освоился. Врач спокойно провела осмотр и дала рекомендации.')
) AS v(alias,rating,comment) ON p.email=v.alias || '@mediora.example' WHERE a.status='completed';
INSERT INTO notifications (user_id,message)
SELECT id,'Ваша запись подтверждена. Детали доступны в разделе «Мои записи».' FROM users WHERE email='patient@mediora.example';
COMMIT;
