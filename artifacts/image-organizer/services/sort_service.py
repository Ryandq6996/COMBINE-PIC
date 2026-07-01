from services import state as state_svc


def suggest_order(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    id_to_img = {img['id']: img for img in st['images']}

    series_orders = {}
    for s in st['series']:
        ids = s.get('image_ids', [])
        ids_sorted = sorted(ids, key=lambda iid: id_to_img.get(iid, {}).get('filename', ''))
        s['image_ids'] = ids_sorted
        series_orders[s['id']] = ids_sorted

    global_order = []
    for s in st['series']:
        global_order.extend(s['image_ids'])
    st['sort_order'] = global_order

    state_svc.save(session_id, upload_dir, st)
    return {'series_orders': series_orders, 'global_order': global_order, 'series': st['series']}


def save_order(session_id, order, upload_dir):
    """order: {series_id: [img_id, ...]}"""
    st = state_svc.get(session_id, upload_dir)
    for s in st['series']:
        if s['id'] in order:
            s['image_ids'] = order[s['id']]

    global_order = []
    for s in st['series']:
        global_order.extend(s['image_ids'])
    st['sort_order'] = global_order

    state_svc.save(session_id, upload_dir, st)
    return {'ok': True}
